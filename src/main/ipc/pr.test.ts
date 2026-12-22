import { EventEmitter } from 'node:events';
import type { IpcMainInvokeEvent } from 'electron';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { ProjectConfig } from '@shared/types/config/projectConfig';
import type { PrInfo } from '@shared/types/github/prInfo';
import type { ReviewDrafts } from '@shared/types/reviews/reviewDrafts';
import type { Dot } from '@shared/types/tabs/dot';
import type { Runner as CommandRunner } from '@main/app/preflight';
import type { PrEvents } from '@main/events/PrEvents';
import type { Runner } from '@main/remote/runner';
import type { SessionManager } from '@main/sessions/SessionManager';
import type { StatusEngine } from '@main/sessions/StatusEngine';
import type { Terminals } from '@main/sessions/Terminals';
import type { IpcDeps } from './index';
import { registerPr } from './pr';
import type { StartQueue } from '@main/sessions/StartQueue';
import { fakeRunner } from '@main/testing/fakeRunner';
import type { IpcDeps as ListsDeps } from './index';

type Handler = (event: IpcMainInvokeEvent, ...args: unknown[]) => Promise<unknown>;

const {
  handle,
  commentOnLine,
  replyToComment,
  resolveThread,
  reviewComments,
  diffLines,
  gh,
  reviewFiles,
  reviewFilePair,
  latestPr,
  searchPr,
  refreshPrs,
  ghRunner,
} = vi.hoisted(() => ({
  handle: vi.fn<(channel: string, handler: Handler) => void>(),
  commentOnLine: vi.fn(),
  replyToComment: vi.fn(),
  resolveThread: vi.fn(),
  reviewComments: vi.fn(),
  diffLines: vi.fn(),
  gh: vi.fn<CommandRunner>(),
  reviewFiles: vi.fn(),
  reviewFilePair: vi.fn(),
  latestPr: vi.fn(),
  searchPr: vi.fn(),
  refreshPrs: vi.fn(),
  ghRunner: vi.fn(),
}));

vi.mock('electron', () => ({ ipcMain: { handle } }));
vi.mock('@main/github/pr', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@main/github/pr')>()),
  diffLines,
}));
vi.mock('@main/github/comments', () => ({
  commentOnLine,
  replyToComment,
  resolveThread,
  reviewComments,
}));
vi.mock('@main/github/ghRunner', () => ({ ghRunner }));
vi.mock('@main/github/reviewDiff', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@main/github/reviewDiff')>()),
  reviewFiles,
  reviewFilePair,
}));

const event = {} as IpcMainInvokeEvent;
const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
const events = { approved: vi.fn(), commented: vi.fn(), replied: vi.fn(), resolved: vi.fn(), reviewed: vi.fn() };
const eventTab = { projectKey: 'DIG', cardKey: 'DIG-44', worktreePath: '/wt', worktreePaths: ['/wt'] };
const pr: PrInfo = {
  number: 33,
  url: 'https://github.com/tahardi/maple/pull/33',
  title: '[MPL-13] GitHub Client',
  state: 'OPEN',
  deviations: 'None',
  needsTaylor: null,
  cardImpacts: null,
  body: '',
  headSha: 'a'.repeat(40),
  mergeable: 'MERGEABLE',
  checks: { passed: 1, failed: 0, pending: 0, total: 1, runs: [] },
};

const polled = (found: PrInfo | null) => ({ data: found, error: null, fetchedAt: '2026-11-12T00:00:00.000Z' });

const project: ProjectConfig = {
  name: 'Dig Days',
  jiraKey: 'DIG',
  jiraBoardId: 1,
  plannerDir: '/tmp/dig',
  repo: 'tahardi/dig-days',
  otherRepos: [],
};
const head = 'a'.repeat(40);
const base = 'c'.repeat(40);

function tabSessions(
  cardKey: string | null = 'DIG-44',
  projectKey = 'DIG',
  sendPrompt = vi.fn(),
  worktreePaths: readonly string[] = ['/wt'],
) {
  return {
    get: () => ({ projectKey, cardKey, worktreePath: '/wt', worktreePaths }),
    sendPrompt,
  } as unknown as SessionManager;
}

function register(
  channel: string,
  worktree: string | null | (() => string | null),
  sessions: SessionManager = tabSessions(),
  over: Partial<IpcDeps> = {},
): (...args: unknown[]) => Promise<unknown> {
  registerPr(
    {
      window: () => null,
      worktreeFor: typeof worktree === 'function' ? worktree : () => worktree,
      project: (key) => Promise.resolve(key === project.jiraKey ? project : null),
      sessions,
      terminals: {} as Terminals,
      status: {} as StatusEngine,
      setActiveTab: () => undefined,
      warnings: () => [],
      xenaStatus: () => null,
      notificationsChoice: () => null,
      setNotifications: () => Promise.resolve(),
      setZoom: () => Promise.resolve(),
      configLoaded: () => Promise.resolve(),
      setLastProject: () => Promise.resolve(),
      lastProject: () => Promise.resolve(null),
      setSeen: () => Promise.resolve(),
      seen: () => Promise.resolve({}),
      startQueue: new EventEmitter() as StartQueue,
      lists: {} as ListsDeps['lists'],
      channel: () => Promise.reject(new Error('reading channel: not faked')),
      switchChannel: () => Promise.resolve(),
      betaMoves: () => null,
      restartIntoBeta: null,
      betaBehind: () => null,
      mergeMain: null,
      releaseBehind: () => null,
      updateRelease: null,
      dictation: {} as never,
      prs: { latest: latestPr, search: searchPr, refresh: refreshPrs },
      jira: new Promise<never>(() => undefined),
      jiraCreds: new Promise<never>(() => undefined),
      watchVault: () => undefined,
      openNoteWindow: () => undefined,
      vaultsChanged: () => undefined,
      reviewsDir: '/tmp/maple/reviews',
      runner: fakeRunner(),
      home: '/home/dev',
      startReview: () => Promise.reject(new Error('opening review: not faked')),
      ...over,
    },
    logger,
    events as unknown as PrEvents,
  );
  const call = handle.mock.calls.find(([name]) => name === channel);
  if (!call) {
    throw new Error(`finding handler for ${channel}`);
  }
  return (...args) => call[1](event, ...args);
}

function get(worktree: string | null): (...args: unknown[]) => Promise<unknown> {
  return register('pr:get', worktree);
}

type Reply = { code: number; stdout: string; stderr: string };

const ok = (stdout = ''): Reply => ({ code: 0, stdout, stderr: '' });

function approver(
  answers: Record<string, Reply> = {},
  worktree: string | null = '/wt',
  cardKey: string | null = 'DIG-44',
  worktreePaths: readonly string[] = ['/wt'],
) {
  const calls: string[] = [];
  gh.mockImplementation((_cmd, args) => {
    const key = args.join(' ');
    calls.push(key);
    return Promise.resolve(answers[key] ?? (key === viewRepo ? ok('main\n') : ok()));
  });
  const sendPrompt = vi.fn(() => {
    calls.push('prompt');
  });
  const sessions = tabSessions(cardKey, 'DIG', sendPrompt, worktreePaths);
  return { approve: register('pr:approve', worktree, sessions), sendPrompt, calls };
}

const viewPin = 'pr view 33 --json headRefOid,headRefName,baseRefName,isCrossRepository';
const viewRepo = 'api repos/{owner}/{repo} --jq .default_branch';
const pinned = (sha: string) =>
  ok(JSON.stringify({ headRefOid: sha, headRefName: 'dig-44-trail', baseRefName: 'main', isCrossRepository: false }));
const postReview = `api --method POST repos/{owner}/{repo}/pulls/33/reviews -f event=APPROVE -f commit_id=${head}`;
const merge = `pr merge 33 --squash --match-head-commit ${head}`;
const digHead = 'b'.repeat(40);
const dig: PrInfo = { ...pr, number: 2, url: 'https://github.com/tahardi/dig-days/pull/2', headSha: digHead };
const digPin = 'pr view 2 --json headRefOid,headRefName,baseRefName,isCrossRepository';
const digReview = `api --method POST repos/{owner}/{repo}/pulls/2/reviews -f event=APPROVE -f commit_id=${digHead}`;
const digMerge = `pr merge 2 --squash --match-head-commit ${digHead}`;
const heads = (found: PrInfo, headSha: string) => ({ url: found.url, headSha });
const noTab = { get: () => null, sendPrompt: vi.fn() } as unknown as SessionManager;

const reviewed: ReviewDrafts = {
  version: 1,
  card: 'DIG-44',
  headSha: head,
  summary: 'Looks close.',
  comments: [{ id: 'c1', path: 'src/c.py', line: 3, body: 'Drop this.', kind: 'review', severity: null }],
};
const postDrafts = [
  `api --method POST repos/{owner}/{repo}/pulls/33/reviews -f event=APPROVE -f commit_id=${head}`,
  '-f body=Looks close.\n\nsrc/c.py:3: Drop this.',
].join(' ');

function reviewer(
  opts: { review?: boolean; dot?: Dot; drafts?: ReviewDrafts | null; clearFails?: boolean; postFails?: boolean } = {},
) {
  const { review = true, dot = 'ready', drafts = reviewed, clearFails = false, postFails = false } = opts;
  const posts: string[] = [];
  const written: unknown[] = [];
  gh.mockImplementation((_cmd, args) => {
    const key = args.join(' ');
    if (key.startsWith('pr view')) {
      return Promise.resolve(pinned(head));
    }
    if (key.endsWith('/files')) {
      return Promise.resolve(ok('[[]]'));
    }
    posts.push(key);
    return Promise.resolve(postFails ? { code: 1, stdout: '', stderr: 'offline' } : ok());
  });
  const exec = vi.fn<Runner['exec']>((_cmd, opts) => {
    if (opts?.input === undefined) {
      return Promise.resolve(drafts === null ? { ...ok(), code: 3 } : ok(JSON.stringify(drafts)));
    }
    written.push(JSON.parse(opts.input));
    return Promise.resolve(clearFails ? { code: 1, stdout: '', stderr: 'disk full' } : ok());
  });
  const sendPrompt = vi.fn();
  const sessions = { get: () => ({ ...eventTab, kind: 'card', review }), sendPrompt } as unknown as SessionManager;
  const status = { statuses: () => [{ tabId: 't1', dot }] } as unknown as StatusEngine;
  const submit = register('pr:submitReview', '/wt', sessions, { status, runner: fakeRunner({ exec }) });
  return { submit, posts, written, sendPrompt, exec };
}

describe('registerPr', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ghRunner.mockReset().mockReturnValue(gh);
    latestPr.mockReset().mockResolvedValue(polled(pr));
  });

  test('get serves the poller latest result and runs no gh command', async () => {
    // given
    const fetched = { data: pr, error: null, fetchedAt: '2026-11-11T12:00:00.000Z' };
    latestPr.mockResolvedValue(fetched);
    const prGet = get('/wt');
    // when
    const result = await prGet('t1');
    // then
    expect(result).toEqual(fetched);
    expect(latestPr).toHaveBeenCalledWith('t1', '/wt');
    expect(gh).not.toHaveBeenCalled();
  });

  test('get returns the last good PR with the error when the poll failed', async () => {
    // given
    const fetched = { data: pr, error: 'listing PRs: offline', fetchedAt: '2026-11-11T12:00:00.000Z' };
    latestPr.mockResolvedValue(fetched);
    const prGet = get('/wt');
    // when
    const result = await prGet('t1');
    // then
    expect(result).toEqual(fetched);
  });

  test.each([
    { channel: 'pr:comment', args: ['t1', 'src/a.ts', null, 3, 'hi', head] },
    { channel: 'pr:reply', args: ['t1', 5, 'hi'] },
    { channel: 'pr:diffLines', args: ['t1', base, head] },
    { channel: 'pr:readFile', args: ['t1', 'src/a.ts', null, base, head] },
    { channel: 'pr:resolve', args: ['t1', 'thread-1', true] },
  ])('$channel runs in the repo of the tab PR', async ({ channel, args }) => {
    // given
    const call = register(channel, '/wt');
    // when
    await call(...args);
    // then
    expect(latestPr).toHaveBeenCalledWith('t1', '/wt');
    expect(ghRunner).toHaveBeenCalledTimes(1);
    expect(ghRunner).toHaveBeenCalledWith('tahardi/maple');
  });

  test.each([
    {
      channel: 'pr:readFile',
      args: ['t1', 'src/a.ts', null, base, head],
      want: /^reading PR file: listing PRs: offline$/,
    },
    {
      channel: 'pr:resolve',
      args: ['t1', 'thread-1', true],
      want: /^resolving thread: listing PRs: offline$/,
    },
  ])('$channel rejects with the poll error when the poller has no PR', async ({ channel, args, want }) => {
    // given
    latestPr.mockResolvedValue({ data: null, error: 'listing PRs: offline', fetchedAt: null });
    const call = register(channel, '/wt');
    // when
    const result = call(...args);
    // then
    await expect(result).rejects.toThrow(want);
  });

  test('get returns no PR when the tab has no worktree', async () => {
    // given
    const prGet = get(null);
    // when
    const result = await prGet('t1');
    // then
    expect(result).toEqual({ data: null, error: null, fetchedAt: null });
    expect(latestPr).not.toHaveBeenCalled();
  });

  test('search serves the poller search for the tab worktree and runs no gh command', async () => {
    // given
    const search = { repos: ['tahardi/maple'], fromOrigin: true };
    searchPr.mockResolvedValue(search);
    const prSearch = register('pr:search', '/wt');
    // when
    const result = await prSearch('t1');
    // then
    expect(result).toEqual(search);
    expect(searchPr).toHaveBeenCalledWith('t1', '/wt');
    expect(gh).not.toHaveBeenCalled();
  });

  test('search returns nothing when the tab has no worktree', async () => {
    // given
    const prSearch = register('pr:search', null);
    // when
    const result = await prSearch('t1');
    // then
    expect(result).toBeNull();
    expect(searchPr).not.toHaveBeenCalled();
  });

  test('open serves the open PRs of every worktree and runs no gh command', async () => {
    // given
    latestPr.mockImplementation((_tabId: string, worktree: string) =>
      Promise.resolve(polled(worktree === '/wt2' ? dig : worktree === '/wt3' ? { ...pr, state: 'MERGED' } : pr)),
    );
    const open = register('pr:open', '/wt', tabSessions('DIG-44', 'DIG', vi.fn(), ['/wt', '/wt2', '/wt3']));
    // when
    const result = await open('t1');
    // then
    expect(result).toEqual([pr, dig]);
    expect(gh).not.toHaveBeenCalled();
  });

  test.each([
    { name: 'an unknown tab', sessions: noTab },
    {
      name: 'a tab with no worktree',
      sessions: {
        get: () => ({ projectKey: 'DIG', cardKey: 'DIG-44', worktreePath: null, worktreePaths: [] }),
        sendPrompt: vi.fn(),
      } as unknown as SessionManager,
    },
  ])('open serves nothing for $name', async ({ sessions }) => {
    // given
    const open = register('pr:open', null, sessions);
    // when
    const result = await open('t1');
    // then
    expect(result).toEqual([]);
    expect(latestPr).not.toHaveBeenCalled();
  });

  test('pr:approve merges every open PR at its head, project repo last, then prompts /card', async () => {
    // given
    latestPr.mockImplementation((_tabId: string, worktree: string) =>
      Promise.resolve(polled(worktree === '/wt' ? dig : pr)),
    );
    const { approve, sendPrompt, calls } = approver(
      { [viewPin]: pinned(head), [digPin]: pinned(digHead) },
      '/wt',
      'DIG-44',
      ['/wt', '/wt2'],
    );
    // when
    await approve('t1', [heads(dig, digHead), heads(pr, head)]);
    // then
    expect(calls).toEqual([viewPin, viewRepo, postReview, merge, digPin, viewRepo, digReview, digMerge, 'prompt']);
    expect(sendPrompt).toHaveBeenCalledTimes(1);
    expect(sendPrompt).toHaveBeenCalledWith('t1', '/card DIG-44');
    expect(refreshPrs).toHaveBeenCalledTimes(1);
    expect(ghRunner.mock.calls).toEqual([['tahardi/maple'], ['tahardi/dig-days']]);
    expect(logger.info).toHaveBeenCalledWith('gh', 'merged', {
      tabId: 't1',
      repo: 'tahardi/dig-days',
      number: 2,
      headSha: digHead,
    });
  });

  test('pr:approve stops at the first failed merge, names what merged, and does not prompt /card', async () => {
    // given
    latestPr.mockImplementation((_tabId: string, worktree: string) =>
      Promise.resolve(polled(worktree === '/wt' ? dig : pr)),
    );
    const { approve, sendPrompt, calls } = approver(
      { [viewPin]: pinned(head), [digPin]: pinned(digHead), [digMerge]: { code: 1, stdout: '', stderr: 'boom' } },
      '/wt',
      'DIG-44',
      ['/wt', '/wt2'],
    );
    // when
    const result = approve('t1', [heads(dig, digHead), heads(pr, head)]);
    // then
    await expect(result).rejects.toThrow(
      'approving PRs: merged maple PR #33; dig-days PR #2 failed: approving PR: merging: boom',
    );
    expect(calls).toContain(merge);
    expect(events.approved.mock.calls).toEqual([[{ ...eventTab, worktreePaths: ['/wt', '/wt2'] }, pr]]);
    expect(logger.info.mock.calls.filter(([, msg]) => msg === 'merged')).toEqual([
      ['gh', 'merged', { tabId: 't1', repo: 'tahardi/maple', number: 33, headSha: head }],
    ]);
    expect(sendPrompt).not.toHaveBeenCalled();
    expect(refreshPrs).toHaveBeenCalledTimes(1);
  });

  test('pr:approve tries nothing after the first PR fails', async () => {
    // given
    latestPr.mockImplementation((_tabId: string, worktree: string) =>
      Promise.resolve(polled(worktree === '/wt' ? dig : pr)),
    );
    const { approve, calls } = approver(
      { [viewPin]: pinned(head), [merge]: { code: 1, stdout: '', stderr: 'boom' } },
      '/wt',
      'DIG-44',
      ['/wt', '/wt2'],
    );
    // when
    const result = approve('t1', [heads(dig, digHead), heads(pr, head)]);
    // then
    await expect(result).rejects.toThrow(
      'approving PRs: merged none; maple PR #33 failed: approving PR: merging: boom; not tried: dig-days PR #2',
    );
    expect(calls).not.toContain(digPin);
  });

  test('pr:approve refuses a PR that is not an open PR of the tab', async () => {
    // given
    const { approve, sendPrompt, calls } = approver({ [viewPin]: pinned(head) });
    // when
    const result = approve('t1', [heads(pr, head), heads(dig, digHead)]);
    // then
    await expect(result).rejects.toThrow(
      /^approving PRs: https:\/\/github.com\/tahardi\/dig-days\/pull\/2 is not an open PR of DIG-44$/,
    );
    expect(calls).toEqual([]);
    expect(sendPrompt).not.toHaveBeenCalled();
  });

  test('pr:approve refuses when an open PR of the tab is missing from the approval', async () => {
    // given
    latestPr.mockImplementation((_tabId: string, worktree: string) =>
      Promise.resolve(polled(worktree === '/wt2' ? dig : pr)),
    );
    const { approve, sendPrompt, calls } = approver({ [viewPin]: pinned(head) }, '/wt', 'DIG-44', ['/wt', '/wt2']);
    // when
    const result = approve('t1', [heads(pr, head)]);
    // then
    await expect(result).rejects.toThrow(
      /^approving PRs: dig-days PR #2 is not in the approval; Approve again once the PR list updates$/,
    );
    expect(calls).toEqual([]);
    expect(sendPrompt).not.toHaveBeenCalled();
  });

  test.each([
    { name: 'there is no PR', found: null },
    { name: 'the PR is merged', found: { ...pr, state: 'MERGED' as const } },
    { name: 'the PR is closed', found: { ...pr, state: 'CLOSED' as const } },
  ])('pr:approve refuses when the tab has no open PR because $name', async ({ found }) => {
    // given
    latestPr.mockResolvedValue(polled(found));
    const { approve, sendPrompt, calls } = approver();
    // when
    const result = approve('t1', [heads(pr, head)]);
    // then
    await expect(result).rejects.toThrow(/^approving PRs: card has no open PR$/);
    expect(calls).toEqual([]);
    expect(sendPrompt).not.toHaveBeenCalled();
  });

  test('pr:approve rejects with the poll error when a worktree lookup failed', async () => {
    // given
    latestPr.mockImplementation((_tabId: string, worktree: string) =>
      Promise.resolve(worktree === '/wt2' ? { data: null, error: 'offline', fetchedAt: null } : polled(pr)),
    );
    const { approve, sendPrompt, calls } = approver({ [viewPin]: pinned(head) }, '/wt', 'DIG-44', ['/wt', '/wt2']);
    // when
    const result = approve('t1', [heads(pr, head)]);
    // then
    await expect(result).rejects.toThrow(/^approving PRs: listing open PRs: offline$/);
    expect(calls).toEqual([]);
    expect(sendPrompt).not.toHaveBeenCalled();
  });

  test('pr:approve rejects an unknown project', async () => {
    // given
    const sessions = tabSessions('NOPE-1', 'NOPE');
    const approve = register('pr:approve', '/wt', sessions);
    // when
    const result = approve('t1', [heads(pr, head)]);
    // then
    await expect(result).rejects.toThrow(/^approving PRs: unknown project NOPE$/);
    expect(latestPr).not.toHaveBeenCalled();
  });

  test.each([
    {
      name: 'pr:approve',
      args: ['t1', [{ url: 'https://github.com/tahardi/maple/pull/33', headSha: 'a'.repeat(40) }]],
      posted: () => gh.mock.calls.map(([, args]) => args.join(' ')).filter((c) => c === postReview || c === merge),
      want: [postReview, merge],
    },
    {
      name: 'pr:comment',
      args: ['t1', 'src/a.ts', null, 3, 'why?', head],
      posted: () => commentOnLine.mock.calls.map(([, , number]) => number as number),
      want: [33],
    },
    {
      name: 'pr:reply',
      args: ['t1', 101, 'thanks'],
      posted: () => replyToComment.mock.calls.map(([, , number]) => number as number),
      want: [33],
    },
  ])('$name acts on the last good PR when the latest poll failed', async ({ name, args, posted, want }) => {
    // given
    latestPr.mockResolvedValue({ data: pr, error: 'listing PRs: offline', fetchedAt: '2026-11-11T12:00:00.000Z' });
    const call = name === 'pr:approve' ? approver({ [viewPin]: pinned(head) }).approve : register(name, '/wt');
    // when
    const result = call(...args);
    // then
    await expect(result).resolves.toBeUndefined();
    expect(posted()).toEqual(want);
    expect(ghRunner).toHaveBeenCalledWith('tahardi/maple');
  });

  test('pr:approve records the approval after it merges', async () => {
    // given
    latestPr.mockResolvedValue(polled(pr));
    const { approve } = approver({ [viewPin]: pinned(head) });
    // when
    await approve('t1', [heads(pr, head)]);
    // then
    expect(events.approved).toHaveBeenCalledWith(eventTab, pr);
  });

  test('pr:approve records nothing when the merge fails', async () => {
    // given
    latestPr.mockResolvedValue(polled(pr));
    const { approve } = approver({
      [viewPin]: pinned(head),
      [merge]: { code: 1, stdout: '', stderr: 'Head branch was modified' },
    });
    // when
    const result = approve('t1', [heads(pr, head)]);
    // then
    await expect(result).rejects.toThrow('merging');
    expect(events.approved).not.toHaveBeenCalled();
  });

  test('pr:approve refuses when the head moved', async () => {
    // given
    latestPr.mockResolvedValue(polled(pr));
    const { approve, sendPrompt, calls } = approver({ [viewPin]: pinned('d'.repeat(40)) });
    // when
    const result = approve('t1', [heads(pr, head)]);
    // then
    await expect(result).rejects.toThrow(
      'approving PRs: merged none; maple PR #33 failed: approving PR: the PR has new commits since the review ' +
        'loaded; Approve again once the review updates',
    );
    expect(calls).toEqual([viewPin, viewRepo]);
    expect(sendPrompt).not.toHaveBeenCalled();
  });

  test('pr:approve reports a failed review', async () => {
    // given
    latestPr.mockResolvedValue(polled(pr));
    const { approve, sendPrompt, calls } = approver({
      [viewPin]: pinned(head),
      [postReview]: { code: 1, stdout: '', stderr: 'HTTP 422' },
    });
    // when
    const result = approve('t1', [heads(pr, head)]);
    // then
    await expect(result).rejects.toThrow(
      /^approving PRs: merged none; maple PR #33 failed: approving PR: reviewing: HTTP 422$/,
    );
    expect(calls).toEqual([viewPin, viewRepo, postReview]);
    expect(sendPrompt).not.toHaveBeenCalled();
  });

  test('pr:approve reports a failed merge', async () => {
    // given
    latestPr.mockResolvedValue(polled(pr));
    const { approve, sendPrompt } = approver({
      [viewPin]: pinned(head),
      [merge]: { code: 1, stdout: '', stderr: 'Head branch was modified' },
    });
    // when
    const result = approve('t1', [heads(pr, head)]);
    // then
    const want = 'approving PRs: merged none; maple PR #33 failed: approving PR: merging: Head branch was modified';
    await expect(result).rejects.toThrow(want);
    expect(sendPrompt).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith('gh', 'failed', { operation: 'pr:approve', tabId: 't1', error: want });
  });

  test.each([
    { name: 'a short sha', approval: [{ url: pr.url, headSha: 'abc123' }] },
    { name: 'an upper-case sha', approval: [{ url: pr.url, headSha: 'A'.repeat(40) }] },
    { name: 'no sha', approval: [{ url: pr.url }] },
    { name: 'a bare sha', approval: head },
    { name: 'an empty approval', approval: [] },
    { name: 'a url that is not a url', approval: [{ url: 'maple#33', headSha: head }] },
    { name: 'more than 20 PRs', approval: Array.from({ length: 21 }, () => ({ url: pr.url, headSha: head })) },
  ])('pr:approve rejects $name', ({ approval }) => {
    // given
    const { approve, calls } = approver();
    // when
    const result = () => approve('t1', approval);
    // then
    expect(result).toThrow('handling pr:approve: arguments are invalid');
    expect(calls).toEqual([]);
  });

  test('pr:approve rejects and calls nothing when the tab has no card', async () => {
    // given
    latestPr.mockResolvedValue(polled(pr));
    const { approve, sendPrompt, calls } = approver({}, '/wt', null);
    // when
    const result = approve('t1', [heads(pr, head)]);
    // then
    await expect(result).rejects.toThrow(/^approving PRs: tab has no card worktree$/);
    expect(latestPr).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
    expect(sendPrompt).not.toHaveBeenCalled();
  });

  test('pr:review returns the files for the open PR', async () => {
    // given
    latestPr.mockResolvedValue({ data: pr, error: null, fetchedAt: null });
    const files = [{ path: 'src/a.ts', status: 'M', oldPath: null, stamp: 'f'.repeat(40) }];
    reviewFiles.mockResolvedValue({ number: 33, headSha: head, baseSha: base, files });
    const review = register('pr:review', '/wt');
    // when
    const result = await review('t1');
    // then
    expect(result).toEqual({
      data: { number: 33, headSha: head, baseSha: base, files },
      error: null,
      fetchedAt: expect.any(String) as string,
    });
    expect(reviewFiles).toHaveBeenCalledWith(gh, 33);
    expect(latestPr).toHaveBeenCalledWith('t1', '/wt');
    expect(ghRunner).toHaveBeenCalledWith('tahardi/maple');
  });

  test.each([
    { name: 'the tab has no worktree', worktree: null, found: pr },
    { name: 'the branch has no PR', worktree: '/wt', found: null },
    { name: 'the PR is merged', worktree: '/wt', found: { ...pr, state: 'MERGED' as const } },
  ])('pr:review returns no review when $name', async ({ worktree, found }) => {
    // given
    latestPr.mockResolvedValue({ data: found, error: null, fetchedAt: null });
    const review = register('pr:review', worktree);
    // when
    const result = await review('t1');
    // then
    expect(result).toEqual({ data: null, error: null, fetchedAt: null });
    expect(reviewFiles).not.toHaveBeenCalled();
  });

  test('pr:review returns the poll error when the poller has no PR', async () => {
    // given
    latestPr.mockResolvedValue({ data: null, error: 'listing PRs: offline', fetchedAt: null });
    const review = register('pr:review', '/wt');
    // when
    const result = await review('t1');
    // then
    expect(result).toEqual({ data: null, error: 'listing PRs: offline', fetchedAt: null });
    expect(reviewFiles).not.toHaveBeenCalled();
  });

  test('pr:review returns and logs the error when the fetch fails', async () => {
    // given
    latestPr.mockResolvedValue({ data: pr, error: null, fetchedAt: null });
    reviewFiles.mockRejectedValue(new Error('fetching review: the PR head moved, try again'));
    const review = register('pr:review', '/wt');
    // when
    const result = await review('t1');
    // then
    const error = 'fetching review: the PR head moved, try again';
    expect(result).toEqual({ data: null, error, fetchedAt: null });
    expect(logger.warn).toHaveBeenCalledWith('gh', 'failed', { operation: 'pr:review', tabId: 't1', error });
  });

  test('pr:readFile logs and rethrows a failed read', async () => {
    // given
    reviewFilePair.mockRejectedValue(new Error('fetching review: HTTP 502'));
    const readFile = register('pr:readFile', '/wt');
    // when
    const result = readFile('t1', 'src/a.ts', null, base, head);
    // then
    await expect(result).rejects.toThrow('fetching review: HTTP 502');
    expect(logger.warn).toHaveBeenCalledWith('gh', 'failed', {
      operation: 'pr:readFile',
      tabId: 't1',
      path: 'src/a.ts',
      error: 'fetching review: HTTP 502',
    });
  });

  test('pr:readFile reads from GitHub at the given commits', async () => {
    // given
    const pair = { kind: 'text', path: 'src/a.ts', base: 'old\n', current: 'new\n' };
    reviewFilePair.mockResolvedValue(pair);
    const readFile = register('pr:readFile', '/wt');
    // when
    const result = await readFile('t1', 'src/a.ts', 'src/old.ts', base, head);
    // then
    expect(result).toEqual(pair);
    expect(reviewFilePair).toHaveBeenCalledWith(gh, 'src/a.ts', 'src/old.ts', base, head);
    expect(ghRunner).toHaveBeenCalledWith('tahardi/maple');
  });

  test('readFile rejects and reads nothing when the tab has no worktree', async () => {
    // given
    const readFile = register('pr:readFile', null);
    // when
    const result = readFile('t1', 'src/a.ts', null, base, head);
    // then
    await expect(result).rejects.toThrow(/^reading PR file: tab has no PR$/);
    expect(latestPr).not.toHaveBeenCalled();
    expect(ghRunner).not.toHaveBeenCalled();
    expect(reviewFilePair).not.toHaveBeenCalled();
  });

  test('readFile rejects when the tab has no PR', async () => {
    // given
    latestPr.mockResolvedValue(polled(null));
    const readFile = register('pr:readFile', '/wt');
    // when
    const result = readFile('t1', 'src/a.ts', null, base, head);
    // then
    await expect(result).rejects.toThrow(/^reading PR file: tab has no PR$/);
    expect(reviewFilePair).not.toHaveBeenCalled();
  });

  test.each([
    { name: 'a bad base sha', path: 'src/a.ts', baseSha: 'main', headSha: head },
    { name: 'a bad head sha', path: 'src/a.ts', baseSha: base, headSha: 'HEAD' },
    { name: 'an empty path', path: '', baseSha: base, headSha: head },
    { name: 'a path that is too long', path: 'a'.repeat(4097), baseSha: base, headSha: head },
  ])('pr:readFile rejects $name', ({ path, baseSha, headSha }) => {
    // given
    const readFile = register('pr:readFile', '/wt');
    // when
    const result = () => readFile('t1', path, null, baseSha, headSha);
    // then
    expect(result).toThrow('handling pr:readFile: arguments are invalid');
    expect(reviewFilePair).not.toHaveBeenCalled();
  });

  test('comment posts the line comment pinned to the given commit', async () => {
    // given
    latestPr.mockResolvedValue(polled(pr));
    const comment = register('pr:comment', '/wt');
    // when
    await comment('t1', 'src/a.ts', null, 3, 'why?', head);
    // then
    expect(commentOnLine).toHaveBeenCalledWith(gh, '/wt', 33, head, {
      path: 'src/a.ts',
      startLine: null,
      line: 3,
      body: 'why?',
    });
  });

  test('comment records the comment length after it posts', async () => {
    // given
    latestPr.mockResolvedValue(polled(pr));
    const comment = register('pr:comment', '/wt');
    // when
    await comment('t1', 'src/a.ts', null, 3, 'why?', head);
    // then
    expect(events.commented).toHaveBeenCalledWith(eventTab, pr, 4);
  });

  test('comment records nothing when the post fails', async () => {
    // given
    latestPr.mockResolvedValue(polled(pr));
    commentOnLine.mockRejectedValueOnce(new Error('commenting on line: line must be part of the diff'));
    const comment = register('pr:comment', '/wt');
    // when
    const result = comment('t1', 'src/a.ts', null, 3, 'why?', head);
    // then
    await expect(result).rejects.toThrow('line must be part of the diff');
    expect(events.commented).not.toHaveBeenCalled();
  });

  test.each([
    {
      name: 'the PR is merged',
      worktree: '/wt',
      found: { ...pr, state: 'MERGED' as const },
      want: 'branch has no open PR',
    },
    { name: 'there is no PR', worktree: '/wt', found: null, want: 'branch has no open PR' },
    { name: 'the tab has no worktree', worktree: null, found: pr, want: 'tab has no card worktree' },
  ])('comment rejects and posts nothing when $name', async ({ worktree, found, want }) => {
    // given
    latestPr.mockResolvedValue(polled(found));
    const comment = register('pr:comment', worktree);
    // when
    const result = comment('t1', 'src/a.ts', null, 3, 'why?', head);
    // then
    await expect(result).rejects.toThrow(`commenting on line: ${want}`);
    expect(commentOnLine).not.toHaveBeenCalled();
  });

  test('comment rejects with the one prefix and logs the path and line when the post fails', async () => {
    // given
    latestPr.mockResolvedValue(polled(pr));
    commentOnLine.mockRejectedValueOnce(new Error('commenting on line: line must be part of the diff'));
    const comment = register('pr:comment', '/wt');
    // when
    const result = comment('t1', 'src/a.ts', null, 3, 'why?', head);
    // then
    await expect(result).rejects.toThrow(/^commenting on line: line must be part of the diff$/);
    expect(logger.warn).toHaveBeenCalledWith('gh', 'failed', {
      operation: 'pr:comment',
      tabId: 't1',
      path: 'src/a.ts',
      startLine: null,
      line: 3,
      error: 'commenting on line: line must be part of the diff',
    });
  });

  test('comment posts on a range of lines', async () => {
    // given
    latestPr.mockResolvedValue(polled(pr));
    const comment = register('pr:comment', '/wt');
    // when
    await comment('t1', 'src/a.ts', 1, 3, 'why?', head);
    // then
    expect(commentOnLine).toHaveBeenCalledWith(gh, '/wt', 33, head, {
      path: 'src/a.ts',
      startLine: 1,
      line: 3,
      body: 'why?',
    });
  });

  test('reply posts on the open PR the poller holds', async () => {
    // given
    latestPr.mockResolvedValue(polled(pr));
    const reply = register('pr:reply', '/wt');
    // when
    await reply('t1', 101, 'thanks');
    // then
    expect(replyToComment).toHaveBeenCalledWith(gh, '/wt', 33, 101, 'thanks');
  });

  test('reply records the reply length after it posts', async () => {
    // given
    latestPr.mockResolvedValue(polled(pr));
    const reply = register('pr:reply', '/wt');
    // when
    await reply('t1', 101, 'thanks');
    // then
    expect(events.replied).toHaveBeenCalledWith(eventTab, pr, 101, 6);
  });

  test('reply succeeds and records nothing when the tab closes during the post', async () => {
    // given
    latestPr.mockResolvedValue(polled(pr));
    let open = true;
    const sessions = { get: vi.fn(() => (open ? eventTab : null)) } as unknown as SessionManager;
    replyToComment.mockImplementationOnce(() => {
      open = false;
      return Promise.resolve();
    });
    const reply = register('pr:reply', '/wt', sessions);
    // when
    const result = reply('t1', 101, 'thanks');
    // then
    await expect(result).resolves.toBeUndefined();
    expect(events.replied).not.toHaveBeenCalled();
  });

  test('reply records nothing when the post fails', async () => {
    // given
    latestPr.mockResolvedValue(polled(pr));
    replyToComment.mockRejectedValueOnce(new Error('replying to comment: not found'));
    const reply = register('pr:reply', '/wt');
    // when
    const result = reply('t1', 101, 'thanks');
    // then
    await expect(result).rejects.toThrow('not found');
    expect(events.replied).not.toHaveBeenCalled();
  });

  test.each([
    {
      name: 'the PR is merged',
      worktree: '/wt',
      found: { ...pr, state: 'MERGED' as const },
      want: 'branch has no open PR',
    },
    { name: 'there is no PR', worktree: '/wt', found: null, want: 'branch has no open PR' },
    { name: 'the tab has no worktree', worktree: null, found: pr, want: 'tab has no card worktree' },
  ])('reply rejects and posts nothing when $name', async ({ worktree, found, want }) => {
    // given
    latestPr.mockResolvedValue(polled(found));
    const reply = register('pr:reply', worktree);
    // when
    const result = reply('t1', 101, 'thanks');
    // then
    await expect(result).rejects.toThrow(`replying to comment: ${want}`);
    expect(replyToComment).not.toHaveBeenCalled();
  });

  test('reply rejects with the one prefix when the PR lookup fails', async () => {
    // given
    latestPr.mockResolvedValueOnce({ data: null, error: 'listing PRs: offline', fetchedAt: null });
    const reply = register('pr:reply', '/wt');
    // when
    const result = reply('t1', 101, 'thanks');
    // then
    await expect(result).rejects.toThrow(/^replying to comment: listing PRs: offline$/);
    expect(replyToComment).not.toHaveBeenCalled();
  });

  test('reply logs the comment id when the post fails', async () => {
    // given
    latestPr.mockResolvedValue(polled(pr));
    replyToComment.mockRejectedValueOnce(new Error('replying to comment: not found'));
    const reply = register('pr:reply', '/wt');
    // when
    const result = reply('t1', 101, 'thanks');
    // then
    await expect(result).rejects.toThrow(/^replying to comment: not found$/);
    expect(logger.warn).toHaveBeenCalledWith('gh', 'failed', {
      operation: 'pr:reply',
      tabId: 't1',
      commentId: 101,
      error: 'replying to comment: not found',
    });
  });

  test('resolve resolves the thread from the tab worktree', async () => {
    // given
    const resolve = register('pr:resolve', '/wt');
    // when
    await resolve('t1', 'PRRT_101', true);
    // then
    expect(resolveThread).toHaveBeenCalledWith(gh, '/wt', 'PRRT_101', true);
  });

  test('resolve records the thread after it resolves', async () => {
    // given
    const resolve = register('pr:resolve', '/wt');
    // when
    await resolve('t1', 'PRRT_101', true);
    // then
    expect(events.resolved).toHaveBeenCalledWith(eventTab, 'PRRT_101', true);
  });

  test('resolve records nothing when it fails', async () => {
    // given
    resolveThread.mockRejectedValueOnce(new Error('resolving thread: not found'));
    const resolve = register('pr:resolve', '/wt');
    // when
    const result = resolve('t1', 'PRRT_101', true);
    // then
    await expect(result).rejects.toThrow('not found');
    expect(events.resolved).not.toHaveBeenCalled();
  });

  test('resolve unresolves the thread from the tab worktree', async () => {
    // given
    const resolve = register('pr:resolve', '/wt');
    // when
    await resolve('t1', 'PRRT_101', false);
    // then
    expect(resolveThread).toHaveBeenCalledWith(gh, '/wt', 'PRRT_101', false);
    expect(events.resolved).toHaveBeenCalledWith(eventTab, 'PRRT_101', false);
  });

  test('resolve rejects and resolves nothing when the tab has no worktree', async () => {
    // given
    const resolve = register('pr:resolve', null);
    // when
    const result = resolve('t1', 'PRRT_101', true);
    // then
    await expect(result).rejects.toThrow('resolving thread: tab has no card worktree');
    expect(resolveThread).not.toHaveBeenCalled();
  });

  test('resolve logs the thread id when it fails', async () => {
    // given
    resolveThread.mockRejectedValueOnce(new Error('resolving thread: not found'));
    const resolve = register('pr:resolve', '/wt');
    // when
    const result = resolve('t1', 'PRRT_101', true);
    // then
    await expect(result).rejects.toThrow(/^resolving thread: not found$/);
    expect(logger.warn).toHaveBeenCalledWith('gh', 'failed', {
      operation: 'pr:resolve',
      tabId: 't1',
      threadId: 'PRRT_101',
      resolved: true,
      error: 'resolving thread: not found',
    });
  });

  test('diffLines returns the ranges at the given commits', async () => {
    // given
    diffLines.mockResolvedValue({ 'src/a.ts': [[1, 4]] });
    const lines = register('pr:diffLines', '/wt');
    // when
    const result = await lines('t1', base, head);
    // then
    expect(result).toEqual({ ranges: { 'src/a.ts': [[1, 4]] } });
    expect(diffLines).toHaveBeenCalledWith(gh, '/wt', base, head);
  });

  test('diffLines rejects when the tab has no PR', async () => {
    // given
    latestPr.mockResolvedValue(polled(null));
    const lines = register('pr:diffLines', '/wt');
    // when
    const result = lines('t1', base, head);
    // then
    await expect(result).rejects.toThrow(/^listing PR files: tab has no PR$/);
    expect(diffLines).not.toHaveBeenCalled();
  });

  test('resolve runs in the repo of the tab PR', async () => {
    // given
    latestPr.mockResolvedValue(polled({ ...pr, url: 'https://github.com/tahardi/xena/pull/9' }));
    const resolve = register('pr:resolve', '/wt');
    // when
    await resolve('t1', 'PRRT_101', true);
    // then
    expect(ghRunner).toHaveBeenCalledWith('tahardi/xena');
    expect(resolveThread).toHaveBeenCalledWith(gh, '/wt', 'PRRT_101', true);
  });

  test.each([{ name: 'the tab has no worktree', worktree: null }])(
    'diffLines returns none when $name',
    async ({ worktree }) => {
      // given
      const lines = register('pr:diffLines', worktree);
      // when
      const result = await lines('t1', base, head);
      // then
      expect(result).toEqual({ ranges: {} });
      expect(diffLines).not.toHaveBeenCalled();
    },
  );

  test.each([
    { name: 'a bad base sha', baseSha: 'main', headSha: head },
    { name: 'a bad head sha', baseSha: base, headSha: 'HEAD' },
  ])('diffLines rejects $name', ({ baseSha, headSha }) => {
    // given
    const lines = register('pr:diffLines', '/wt');
    // when
    const result = () => lines('t1', baseSha, headSha);
    // then
    expect(result).toThrow('handling pr:diffLines: arguments are invalid');
    expect(diffLines).not.toHaveBeenCalled();
  });

  test.each([
    { name: 'a short sha', headSha: 'a'.repeat(39) },
    { name: 'a ref name', headSha: 'HEAD' },
  ])('comment rejects $name', ({ headSha }) => {
    // given
    const comment = register('pr:comment', '/wt');
    // when
    const result = () => comment('t1', 'src/a.ts', null, 3, 'why?', headSha);
    // then
    expect(result).toThrow('handling pr:comment: arguments are invalid');
    expect(commentOnLine).not.toHaveBeenCalled();
  });

  test('comment rejects with the one prefix when the PR lookup fails', async () => {
    // given
    latestPr.mockResolvedValueOnce({ data: null, error: 'listing PRs: offline', fetchedAt: null });
    const comment = register('pr:comment', '/wt');
    // when
    const result = comment('t1', 'src/a.ts', null, 3, 'why?', head);
    // then
    await expect(result).rejects.toThrow(/^commenting on line: listing PRs: offline$/);
    expect(commentOnLine).not.toHaveBeenCalled();
  });

  test('logs a failed diffLines lookup at warn and rejects', async () => {
    // given
    diffLines.mockRejectedValueOnce(new Error('listing PR files: offline'));
    const lines = register('pr:diffLines', '/wt');
    // when
    const result = lines('t1', base, head);
    // then
    await expect(result).rejects.toThrow('listing PR files: offline');
    expect(logger.warn).toHaveBeenCalledWith('gh', 'failed', {
      operation: 'pr:diffLines',
      tabId: 't1',
      error: 'listing PR files: offline',
    });
  });

  test('comments lists the review comments on the poller PR in its repo', async () => {
    // given
    latestPr.mockResolvedValue({ data: pr, error: null, fetchedAt: '2026-11-11T12:00:00.000Z' });
    const found = [{ path: 'src/a.ts', line: 3, author: 'tahardi', body: 'why?' }];
    reviewComments.mockResolvedValue(found);
    const comments = register('pr:comments', '/wt');
    // when
    const result = await comments('t1');
    // then
    expect(result).toEqual(found);
    expect(latestPr).toHaveBeenCalledWith('t1', '/wt');
    expect(ghRunner).toHaveBeenCalledWith('tahardi/maple');
    expect(reviewComments).toHaveBeenCalledWith(gh, '/wt', 33);
  });

  test.each([
    { name: 'the tab has no worktree', worktree: null, found: pr },
    { name: 'the branch has no PR', worktree: '/wt', found: null },
  ])('comments returns none when $name', async ({ worktree, found }) => {
    // given
    latestPr.mockResolvedValue({ data: found, error: null, fetchedAt: null });
    const comments = register('pr:comments', worktree);
    // when
    const result = await comments('t1');
    // then
    expect(result).toEqual([]);
    expect(reviewComments).not.toHaveBeenCalled();
  });

  test('comments lists the comments on the last good PR when the latest poll failed', async () => {
    // given
    latestPr.mockResolvedValue({ data: pr, error: 'listing PRs: offline', fetchedAt: '2026-11-11T12:00:00.000Z' });
    reviewComments.mockResolvedValue([]);
    const comments = register('pr:comments', '/wt');
    // when
    const result = await comments('t1');
    // then
    expect(result).toEqual([]);
    expect(reviewComments).toHaveBeenCalledWith(gh, '/wt', 33);
  });

  test('comments rejects with the poll error when the poller has no PR', async () => {
    // given
    latestPr.mockResolvedValue({ data: null, error: 'listing PRs: offline', fetchedAt: null });
    const comments = register('pr:comments', '/wt');
    // when
    const result = comments('t1');
    // then
    await expect(result).rejects.toThrow('listing PRs: offline');
    expect(reviewComments).not.toHaveBeenCalled();
  });

  test('logs a failed comments lookup at warn and rejects', async () => {
    // given
    latestPr.mockResolvedValue({ data: pr, error: null, fetchedAt: '2026-11-11T12:00:00.000Z' });
    reviewComments.mockRejectedValue(new Error('listing review comments: offline'));
    const comments = register('pr:comments', '/wt');
    // when
    const result = comments('t1');
    // then
    await expect(result).rejects.toThrow('listing review comments: offline');
    expect(logger.warn).toHaveBeenCalledWith('gh', 'failed', {
      operation: 'pr:comments',
      tabId: 't1',
      error: 'listing review comments: offline',
    });
  });

  test('pr:approve refuses a review tab and merges nothing', async () => {
    // given
    const sendPrompt = vi.fn();
    const sessions = {
      get: () => ({ ...eventTab, kind: 'card', review: true }),
      sendPrompt,
    } as unknown as SessionManager;
    const approve = register('pr:approve', '/wt', sessions);
    // when
    const result = approve('t1', [heads(pr, head)]);
    // then
    await expect(result).rejects.toThrow('approving PRs: a review tab never merges');
    expect(gh).not.toHaveBeenCalled();
    expect(sendPrompt).not.toHaveBeenCalled();
  });

  test('pr:submitReview posts the drafts at the PR and clears them', async () => {
    // given
    const { submit, posts, written, sendPrompt, exec } = reviewer();
    // when
    await submit('t1', 'APPROVE', reviewed);
    // then
    const commands = exec.mock.calls.map(([cmd]) => cmd.join(' '));
    expect(commands).toEqual(expect.arrayContaining([expect.stringContaining('/tmp/maple/reviews/DIG-44.json')]));
    expect(ghRunner).toHaveBeenCalledWith('tahardi/maple');
    expect(posts).toEqual([postDrafts]);
    expect(written).toEqual([{ ...reviewed, summary: '', comments: [] }]);
    expect(refreshPrs).toHaveBeenCalledOnce();
    expect(sendPrompt).not.toHaveBeenCalled();
    expect(events.reviewed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(eventTab), pr, 'APPROVE', 1);
    expect(logger.info).toHaveBeenCalledWith('gh', 'reviewed', {
      tabId: 't1',
      repo: 'tahardi/maple',
      number: 33,
      event: 'APPROVE',
      headSha: head,
    });
  });

  test('pr:submitReview refuses a tab that is not a review tab', async () => {
    // given
    const { submit, posts } = reviewer({ review: false });
    // when
    const result = submit('t1', 'APPROVE', reviewed);
    // then
    await expect(result).rejects.toThrow('submitting review: not a review tab');
    expect(posts).toEqual([]);
  });

  test('pr:submitReview refuses while Claude is working', async () => {
    // given
    const { submit, posts } = reviewer({ dot: 'working' });
    // when
    const result = submit('t1', 'APPROVE', reviewed);
    // then
    await expect(result).rejects.toThrow('submitting review: Claude is working');
    expect(posts).toEqual([]);
  });

  test.each([
    { name: 'no drafts', drafts: null },
    { name: 'only drafts that were already posted', drafts: { ...reviewed, summary: '', comments: [] } },
  ])('pr:submitReview refuses when the card has $name', async ({ drafts }) => {
    // given
    const { submit, posts } = reviewer({ drafts });
    // when
    const result = submit('t1', 'APPROVE', reviewed);
    // then
    await expect(result).rejects.toThrow('submitting review: no review drafts for DIG-44');
    expect(posts).toEqual([]);
  });

  test.each([
    { name: 'commit', drafts: { ...reviewed, headSha: 'b'.repeat(40) } },
    { name: 'summary', drafts: { ...reviewed, summary: 'Ship it.' } },
    { name: 'comments', drafts: { ...reviewed, comments: [{ ...reviewed.comments[0], body: 'Keep this.' }] } },
  ])('pr:submitReview refuses when the $name changed since the drafts were shown', async ({ drafts }) => {
    // given
    const { submit, posts } = reviewer({ drafts });
    // when
    const result = submit('t1', 'APPROVE', reviewed);
    // then
    await expect(result).rejects.toThrow('submitting review: the drafts changed; look again');
    expect(posts).toEqual([]);
  });

  test('pr:submitReview says the review posted when clearing the drafts fails', async () => {
    // given
    const { submit, posts } = reviewer({ clearFails: true });
    // when
    const result = submit('t1', 'APPROVE', reviewed);
    // then
    await expect(result).rejects.toThrow(
      /^submitting review: posted, but clearing review drafts: DIG-44\.json: .*disk full$/,
    );
    expect(posts).toEqual([postDrafts]);
    expect(events.reviewed).toHaveBeenCalledExactlyOnceWith(expect.objectContaining(eventTab), pr, 'APPROVE', 1);
    expect(refreshPrs).toHaveBeenCalledOnce();
  });

  test('pr:submitReview keeps the drafts when the post fails', async () => {
    // given
    const { submit, written } = reviewer({ postFails: true });
    // when
    const result = submit('t1', 'APPROVE', reviewed);
    // then
    await expect(result).rejects.toThrow('submitting review: posting: offline');
    expect(written).toEqual([]);
    expect(events.reviewed).not.toHaveBeenCalled();
    expect(refreshPrs).toHaveBeenCalledOnce();
  });
});
