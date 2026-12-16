import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test, vi } from 'vitest';
import type { DraftComment } from '@shared/types/reviews/draftComment';
import type { ReviewDrafts } from '@shared/types/reviews/reviewDrafts';
import type { Runner } from '@main/app/preflight';
import { submitReview } from './submitReview';

type Reply = { code: number; stdout: string; stderr: string };

const files = readFileSync(join(import.meta.dirname, '../../../test/fixtures/gh/pr-files.json'), 'utf8');
const head = 'a'.repeat(40);
const viewPin = 'pr view 33 --json headRefOid,headRefName,isCrossRepository';
const listFiles = 'api --paginate --slurp repos/{owner}/{repo}/pulls/33/files';
const ok = (stdout = ''): Reply => ({ code: 0, stdout, stderr: '' });

function pin(overrides: Record<string, unknown> = {}): Reply {
  return ok(
    JSON.stringify({
      headRefOid: head,
      headRefName: 'mpl-526-submit-review',
      isCrossRepository: false,
      ...overrides,
    }),
  );
}

function draft(overrides: Partial<DraftComment> = {}): DraftComment {
  return {
    id: 'c1',
    path: 'README.md',
    line: 40,
    body: 'Name the folder.',
    kind: 'review',
    severity: null,
    ...overrides,
  };
}

function drafts(comments: DraftComment[], summary = 'Summary'): ReviewDrafts {
  return { version: 1, card: 'MPL-526', headSha: head, summary, comments };
}

function runner(view: Reply = pin(), posted: Reply = ok(), listed: Reply = ok(files)) {
  return vi.fn<Runner>((_cmd, args) => {
    const key = args.join(' ');
    return Promise.resolve(key === viewPin ? view : key === listFiles ? listed : posted);
  });
}

function posts(run: ReturnType<typeof runner>): string[][] {
  return run.mock.calls.map(([, args]) => args).filter((args) => args.includes('POST'));
}

describe('submitReview', () => {
  test('posts one review with on-diff drafts as comments and off-diff drafts in the body', async () => {
    // given
    const run = runner();
    const given = drafts([
      draft(),
      draft({ id: 'c2', path: 'src/c.py', line: 3, body: 'Drop this.' }),
      draft({ id: 'c3', path: 'README.md', line: 50, body: 'Past the hunk.' }),
      draft({ id: 'c4', path: 'src/main/github/new.ts', line: 1, body: '@file {owner}' }),
    ]);
    // when
    await submitReview(run, 33, 'MPL-526', 'APPROVE', given);
    // then
    expect(posts(run)).toEqual([
      [
        'api',
        '--method',
        'POST',
        'repos/{owner}/{repo}/pulls/33/reviews',
        '-f',
        'event=APPROVE',
        '-f',
        `commit_id=${head}`,
        '-f',
        'body=Summary\n\nsrc/c.py:3: Drop this.\n\nREADME.md:50: Past the hunk.',
        '-f',
        'comments[][path]=README.md',
        '-F',
        'comments[][line]=40',
        '-f',
        'comments[][side]=RIGHT',
        '-f',
        'comments[][body]=Name the folder.',
        '-f',
        'comments[][path]=src/main/github/new.ts',
        '-F',
        'comments[][line]=1',
        '-f',
        'comments[][side]=RIGHT',
        '-f',
        'comments[][body]=@file {owner}',
      ],
    ]);
  });

  test('prefixes security drafts with Security and their severity', async () => {
    // given
    const run = runner();
    const given = drafts([
      draft({ kind: 'security', severity: 'high', body: 'Quote it.' }),
      draft({ id: 'c2', path: 'src/c.py', line: 3, kind: 'security', severity: 'medium', body: 'Pin it.' }),
    ]);
    // when
    await submitReview(run, 33, 'MPL-526', 'REQUEST_CHANGES', given);
    // then
    expect(posts(run)[0]).toContain('comments[][body]=Security (high): Quote it.');
    expect(posts(run)[0]).toContain('body=Summary\n\nsrc/c.py:3: Security (medium): Pin it.');
  });

  test.each(['APPROVE', 'REQUEST_CHANGES'] as const)('posts event %s at the drafts head', async (event) => {
    // given
    const run = runner();
    // when
    await submitReview(run, 33, 'MPL-526', event, drafts([]));
    // then
    expect(posts(run)).toHaveLength(1);
    expect(posts(run)[0]).toEqual(expect.arrayContaining([`event=${event}`, `commit_id=${head}`, 'body=Summary']));
  });

  test('puts drafts on a file with no patch in the body', async () => {
    // given
    const run = runner();
    const given = drafts([draft({ path: 'test/e2e/fixtures/jira.env', line: 1, body: 'Rename it.' })], '');
    // when
    await submitReview(run, 33, 'MPL-526', 'REQUEST_CHANGES', given);
    // then
    expect(posts(run)[0]).toContain('body=test/e2e/fixtures/jira.env:1: Rename it.');
    expect(posts(run)[0]).not.toContain('comments[][side]=RIGHT');
  });

  test.each([
    { name: 'a fork', view: pin({ isCrossRepository: true }), given: drafts([]), want: 'PR comes from a fork' },
    {
      name: 'a moved head',
      view: pin({ headRefOid: 'b'.repeat(40) }),
      given: drafts([]),
      want: 'the PR has new commits since the review; ask the session to review again',
    },
    {
      name: 'another branch',
      view: pin({ headRefName: 'mpl-5-other' }),
      given: drafts([]),
      want: 'branch mpl-5-other is not for MPL-526',
    },
    {
      name: 'an empty request for changes',
      view: pin(),
      given: drafts([draft()], ' '),
      want: 'Request changes needs a summary or a comment outside the diff',
    },
  ])('refuses $name and posts nothing', async ({ view, given, want }) => {
    // given
    const run = runner(view);
    // when
    const result = submitReview(run, 33, 'MPL-526', 'REQUEST_CHANGES', given);
    // then
    await expect(result).rejects.toThrow(`submitting review: ${want}`);
    expect(posts(run)).toEqual([]);
  });

  test.each([
    { name: 'the gh error', stdout: '', want: 'submitting review: posting: offline' },
    {
      name: 'the reason GitHub gives',
      stdout: '{"message":"Unprocessable Entity","errors":["Can not approve your own pull request"]}',
      want: 'submitting review: posting: Can not approve your own pull request',
    },
  ])('rejects with $name when posting fails', async ({ stdout, want }) => {
    // given
    const run = runner(pin(), { code: 1, stdout, stderr: 'offline' });
    // when
    const result = submitReview(run, 33, 'MPL-526', 'APPROVE', drafts([]));
    // then
    await expect(result).rejects.toThrow(want);
  });

  test('rejects when the PR cannot be read', async () => {
    // given
    const run = runner({ code: 1, stdout: '', stderr: 'offline' });
    // when
    const result = submitReview(run, 33, 'MPL-526', 'APPROVE', drafts([]));
    // then
    await expect(result).rejects.toThrow('submitting review: reading PR head: offline');
    expect(posts(run)).toEqual([]);
  });

  test('rejects and posts nothing when the PR files cannot be listed', async () => {
    // given
    const run = runner(pin(), ok(), { code: 1, stdout: '', stderr: 'offline' });
    // when
    const result = submitReview(run, 33, 'MPL-526', 'APPROVE', drafts([draft()]));
    // then
    await expect(result).rejects.toThrow('submitting review: listing PR files: offline');
    expect(posts(run)).toEqual([]);
  });

  test('keeps a draft on its line when its file is on the second page', async () => {
    // given
    const pages = (JSON.parse(files) as { filename: string }[][]).flat();
    const second = pages.filter((f) => f.filename === 'README.md');
    const first = pages.filter((f) => f.filename !== 'README.md');
    const run = runner(pin(), ok(), ok(JSON.stringify([first, second])));
    // when
    await submitReview(run, 33, 'MPL-526', 'APPROVE', drafts([draft()]));
    // then
    expect(posts(run)[0]).toEqual(expect.arrayContaining(['body=Summary', 'comments[][path]=README.md']));
  });

  test('never merges', async () => {
    // given
    const run = runner();
    // when
    await submitReview(run, 33, 'MPL-526', 'APPROVE', drafts([draft()]));
    // then
    expect(run.mock.calls.filter(([, args]) => args.includes('merge'))).toEqual([]);
  });
});
