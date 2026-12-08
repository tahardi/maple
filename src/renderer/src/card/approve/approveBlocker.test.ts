import type { PrInfo } from '@shared/types/github/prInfo';
import type { Review } from '@shared/types/github/review';
import type { Dot } from '@shared/types/tabs/dot';
import { approveBlocker } from './approveBlocker';

const pr: PrInfo = {
  number: 7,
  url: 'https://github.com/tahardi/dig-days/pull/7',
  title: '[DIG-44] Trail Map',
  state: 'OPEN',
  deviations: null,
  needsTaylor: null,
  cardImpacts: null,
  body: '',
  headSha: 'a'.repeat(40),
  mergeable: 'MERGEABLE',
  checks: { passed: 3, failed: 0, pending: 0, total: 3, runs: [] },
};

const review: Review = {
  number: 7,
  headSha: 'a'.repeat(40),
  baseSha: 'b'.repeat(40),
  added: 0,
  removed: 0,
  files: [],
};

type Overrides = {
  pr?: PrInfo | null;
  open?: readonly PrInfo[];
  review?: Review | null;
  dot?: Dot;
  worktreeExists?: boolean;
};

const dotclaude: PrInfo = {
  ...pr,
  number: 2,
  url: 'https://github.com/tahardi/dotclaude/pull/2',
  headSha: 'e'.repeat(40),
};
const failing = { passed: 2, failed: 1, pending: 0, total: 3, runs: [] };

function blocker(overrides: Overrides = {}): string | null {
  const shown = overrides.pr === undefined ? pr : overrides.pr;
  return approveBlocker({
    pr: shown,
    open: overrides.open ?? (shown?.state === 'OPEN' ? [shown] : []),
    review: overrides.review === undefined ? review : overrides.review,
    dot: overrides.dot ?? 'ready',
    worktreeExists: overrides.worktreeExists ?? true,
  });
}

describe('approveBlocker', () => {
  test.each([
    { name: 'there is no worktree', overrides: { worktreeExists: false }, reason: 'No worktree' },
    { name: 'the agent is working', overrides: { dot: 'working' as const }, reason: 'Agent is working' },
    {
      name: 'checks are failing',
      overrides: { pr: { ...pr, checks: failing } },
      reason: 'Checks are failing on dig-days PR #7',
    },
    { name: 'the review is not loaded', overrides: { review: null }, reason: 'Review not loaded' },
    {
      name: 'the PR has new commits',
      overrides: { pr: { ...pr, headSha: 'c'.repeat(40) } },
      reason: 'PR has new commits',
    },
  ])('Approve is disabled when $name', ({ overrides, reason }) => {
    // when
    const got = blocker(overrides);
    // then
    expect(got).toBe(reason);
  });

  test.each([
    { name: 'there is no PR', shown: null, want: 'No PR yet' },
    {
      name: 'the shown PR merged and none is open',
      shown: { ...pr, state: 'MERGED' as const },
      want: 'Already merged',
    },
    { name: 'the shown PR closed and none is open', shown: { ...pr, state: 'CLOSED' as const }, want: 'PR closed' },
  ])('says $want when $name', ({ shown, want }) => {
    // when
    const got = blocker({ pr: shown, open: [] });
    // then
    expect(got).toBe(want);
  });

  test('says the PR list is not loaded when the shown open PR is missing from it', () => {
    // when
    const got = blocker({ open: [dotclaude] });
    // then
    expect(got).toBe('PR list not loaded');
  });

  test('names the PR whose checks are failing', () => {
    // when
    const got = blocker({ open: [pr, { ...dotclaude, checks: failing }] });
    // then
    expect(got).toBe('Checks are failing on dotclaude PR #2');
  });

  test('skips the review checks when the shown PR is merged and another is open', () => {
    // when
    const got = blocker({ pr: { ...pr, state: 'MERGED' }, open: [dotclaude], review: null });
    // then
    expect(got).toBeNull();
  });

  test.each(['waiting', 'ready', 'idle'] as const)('Approve is enabled when the dot is %s', (dot) => {
    // when
    const got = blocker({ dot });
    // then
    expect(got).toBeNull();
  });

  test('Approve is enabled while checks are only pending', () => {
    // when
    const got = blocker({ pr: { ...pr, checks: { passed: 1, failed: 0, pending: 2, total: 3, runs: [] } } });
    // then
    expect(got).toBeNull();
  });

  test.each([
    { name: 'working beats no PR', overrides: { dot: 'working' as const, pr: null }, reason: 'Agent is working' },
    {
      name: 'no worktree beats working',
      overrides: { dot: 'working' as const, worktreeExists: false },
      reason: 'No worktree',
    },
    {
      name: 'failing checks beat a missing review',
      overrides: { pr: { ...pr, checks: failing }, review: null },
      reason: 'Checks are failing on dig-days PR #7',
    },
  ])('Approve shows one reason: $name', ({ overrides, reason }) => {
    // when
    const got = blocker(overrides);
    // then
    expect(got).toBe(reason);
  });
});
