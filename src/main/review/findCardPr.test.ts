import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test, vi } from 'vitest';
import type { Runner } from '@main/app/preflight';
import { findCardPr } from './findCardPr';

const openPrs = readFileSync(join(import.meta.dirname, '../../../test/fixtures/gh/pr-list-open.json'), 'utf8');

type Reply = { code: number; stdout: string; stderr: string };

const ok = (stdout: string): Reply => ({ code: 0, stdout, stderr: '' });

const prs = (headRefName: string, isCrossRepository = false): Reply =>
  ok(JSON.stringify([{ number: 7, headRefName, isCrossRepository }]));

const listArgs = (repo: string): string[] => [
  'pr',
  'list',
  '--repo',
  repo,
  '--state',
  'open',
  '--limit',
  '100',
  '--json',
  'number,headRefName,isCrossRepository',
];

function runnerFor(replies: Record<string, Reply>) {
  return vi.fn<Runner>((_cmd, args) => Promise.resolve(replies[args[3]]));
}

describe('findCardPr', () => {
  test('finds the one open PR whose branch is named for the card', async () => {
    // given
    const run = runnerFor({ 'o/dig-days': ok(openPrs) });
    // when
    const pr = await findCardPr(run, ['o/dig-days'], 'DIG-44');
    // then
    expect(pr).toEqual({ repo: 'o/dig-days', number: 50, branch: 'dig-44-offline-tiles' });
    expect(run.mock.calls).toEqual([['gh', listArgs('o/dig-days')]]);
  });

  test('looks in the other repos when the project repo has no PR', async () => {
    // given
    const run = runnerFor({ 'o/dig-days': ok('[]'), 'o/halo': ok(openPrs) });
    // when
    const pr = await findCardPr(run, ['o/dig-days', 'o/halo'], 'DIG-44');
    // then
    expect(pr).toEqual({ repo: 'o/halo', number: 50, branch: 'dig-44-offline-tiles' });
    expect(run.mock.calls).toEqual([
      ['gh', listArgs('o/dig-days')],
      ['gh', listArgs('o/halo')],
    ]);
  });

  test.each([
    { case: 'no open PR', first: ok('[]'), error: 'finding PR: no open PR for DIG-44' },
    {
      case: 'two PRs across repos',
      first: prs('dig-44-more'),
      second: ok(openPrs),
      error: 'finding PR: DIG-44 has 2 open PRs; Review takes one',
    },
    {
      case: 'a fork PR',
      first: prs('dig-44-offline-tiles', true),
      error: 'finding PR: the PR for DIG-44 comes from a fork',
    },
    {
      case: 'a branch that is not a plain name',
      first: prs('dig-44-X;rm'),
      error: 'finding PR: branch dig-44-X;rm is not a plain name',
    },
    {
      case: 'a branch with two dots',
      first: prs('dig-44-a..b'),
      error: 'finding PR: branch dig-44-a..b is not a plain name',
    },
    {
      case: 'a gh failure',
      first: { code: 1, stdout: '', stderr: 'boom\n' },
      error: 'finding PR: listing PRs in o/dig-days: boom',
    },
  ])('rejects $case', async ({ first, second = ok('[]'), error }) => {
    // given
    const run = runnerFor({ 'o/dig-days': first, 'o/halo': second });
    // when
    const found = findCardPr(run, ['o/dig-days', 'o/halo'], 'DIG-44');
    // then
    await expect(found).rejects.toThrow(new Error(error));
  });
});
