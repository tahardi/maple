import { describe, expect, test } from 'vitest';
import type { Dot } from '@shared/types/tabs/dot';
import type { TabState } from '@shared/types/tabs/tabState';
import type { TabStatus } from '@shared/types/tabs/tabStatus';
import type { PrInfo } from '@shared/types/github/prInfo';
import { nextDot, projectCounts, type DotInput } from './dots';

const pr = (state: PrInfo['state'], failed: number): PrInfo => ({
  number: 1,
  url: 'https://github.com/o/r/pull/1',
  title: 'PR',
  state,
  deviations: null,
  needsTaylor: null,
  cardImpacts: null,
  body: '',
  headSha: 'a'.repeat(40),
  mergeable: 'MERGEABLE',
  checks: { passed: 3 - failed, failed, pending: 0, total: 3, runs: [] },
});

describe('nextDot', () => {
  test.each<{ name: string; input: DotInput; want: Dot }>([
    { name: 'prompt starts work', input: { type: 'prompt' }, want: 'working' },
    { name: 'permission waits', input: { type: 'permission' }, want: 'waiting' },
    { name: 'a background agent keeps working', input: { type: 'background' }, want: 'working' },
    { name: 'a usage limit waits for the reset', input: { type: 'limit' }, want: 'limited' },
    {
      name: 'planner stop is idle',
      input: { type: 'stop', kind: 'planner', cardStatus: null, prs: [] },
      want: 'idle',
    },
    {
      name: 'planner stop with a done status is idle',
      input: { type: 'stop', kind: 'planner', cardStatus: 'Done', prs: [] },
      want: 'idle',
    },
    {
      name: 'done card is merged',
      input: { type: 'stop', kind: 'card', cardStatus: 'Done', prs: [] },
      want: 'merged',
    },
    {
      name: 'done card with a merged PR is merged',
      input: { type: 'stop', kind: 'card', cardStatus: 'Done', prs: [pr('MERGED', 0)] },
      want: 'merged',
    },
    {
      name: 'done card with failing checks is merged',
      input: { type: 'stop', kind: 'card', cardStatus: 'Done', prs: [pr('OPEN', 2)] },
      want: 'merged',
    },
    {
      name: 'reviewable card is ready',
      input: { type: 'stop', kind: 'card', cardStatus: 'In Review', prs: [pr('OPEN', 0)] },
      want: 'ready',
    },
    {
      name: 'failing checks wait',
      input: { type: 'stop', kind: 'card', cardStatus: 'In Review', prs: [pr('OPEN', 1)] },
      want: 'waiting',
    },
    {
      name: 'to do card waits',
      input: { type: 'stop', kind: 'card', cardStatus: 'To Do', prs: [] },
      want: 'waiting',
    },
    {
      name: 'in progress card waits',
      input: { type: 'stop', kind: 'card', cardStatus: 'In Progress', prs: [pr('OPEN', 0)] },
      want: 'waiting',
    },
    {
      name: 'in review without a PR waits',
      input: { type: 'stop', kind: 'card', cardStatus: 'In Review', prs: [] },
      want: 'waiting',
    },
    {
      name: 'in review with a merged PR waits',
      input: { type: 'stop', kind: 'card', cardStatus: 'In Review', prs: [pr('MERGED', 0)] },
      want: 'waiting',
    },
    {
      name: 'in review with a closed PR waits',
      input: { type: 'stop', kind: 'card', cardStatus: 'In Review', prs: [pr('CLOSED', 0)] },
      want: 'waiting',
    },
    {
      name: 'in review with two green open PRs is ready',
      input: { type: 'stop', kind: 'card', cardStatus: 'In Review', prs: [pr('OPEN', 0), pr('OPEN', 0)] },
      want: 'ready',
    },
    {
      name: 'in review with one failing open PR waits',
      input: { type: 'stop', kind: 'card', cardStatus: 'In Review', prs: [pr('OPEN', 0), pr('OPEN', 1)] },
      want: 'waiting',
    },
    {
      name: 'in review with a merged PR and a green open PR is ready',
      input: { type: 'stop', kind: 'card', cardStatus: 'In Review', prs: [pr('MERGED', 0), pr('OPEN', 0)] },
      want: 'ready',
    },
    {
      name: 'in review with only merged PRs waits',
      input: { type: 'stop', kind: 'card', cardStatus: 'In Review', prs: [pr('MERGED', 0), pr('MERGED', 0)] },
      want: 'waiting',
    },
  ])('$name', ({ input, want }) => {
    // given
    const args = [input] as const;
    // when
    const got = nextDot(...args);
    // then
    expect(got).toBe(want);
  });
});

const tab = (id: string, projectKey: string): TabState => ({
  id,
  projectKey,
  kind: 'card',
  cardKey: `${projectKey}-${id}`,
  sessionId: id,
  worktreePath: null,
  worktreePaths: [],
});
const status = (tabId: string, dot: Dot): TabStatus => ({
  tabId,
  dot,
  sessionAlive: true,
  exitCode: null,
  resumeFailed: false,
  sync: null,
});

describe('projectCounts', () => {
  test('counts waiting and ready tabs per project', () => {
    // given
    const tabs = [tab('1', 'DIG'), tab('2', 'DIG'), tab('3', 'BEAR'), tab('4', 'DIG')];
    const statuses = [status('1', 'waiting'), status('2', 'ready'), status('3', 'idle'), status('4', 'merged')];
    // when
    const got = projectCounts(tabs, statuses);
    // then
    expect(got).toEqual({ DIG: { waiting: 1, ready: 1 }, BEAR: { waiting: 0, ready: 0 } });
  });

  test.each([
    { name: 'a tab with no status', tabs: [tab('1', 'DIG')], statuses: [], want: { DIG: { waiting: 0, ready: 0 } } },
    {
      name: 'a status for a closed tab',
      tabs: [tab('1', 'DIG')],
      statuses: [status('1', 'working'), status('9', 'waiting')],
      want: { DIG: { waiting: 0, ready: 0 } },
    },
    { name: 'no tabs', tabs: [], statuses: [status('9', 'ready')], want: {} },
  ])('counts nothing for $name', ({ tabs, statuses, want }) => {
    // given
    const args = [tabs, statuses] as const;
    // when
    const got = projectCounts(...args);
    // then
    expect(got).toEqual(want);
  });
});
