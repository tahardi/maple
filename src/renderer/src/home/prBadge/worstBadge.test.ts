import type { PrInfo } from '@shared/types/github/prInfo';
import { worstBadge } from './worstBadge';

const READY: PrInfo = {
  number: 1,
  url: 'https://github.com/o/r/pull/1',
  title: 'PR',
  state: 'OPEN',
  deviations: null,
  needsTaylor: null,
  cardImpacts: null,
  body: '',
  headSha: 'abc',
  mergeable: 'MERGEABLE',
  checks: { passed: 2, failed: 0, pending: 0, total: 2, runs: [] },
};
const HAND_TEST: PrInfo = { ...READY, needsTaylor: 'try it' };
const RUNNING: PrInfo = { ...READY, checks: { ...READY.checks, pending: 1 } };
const FAILING: PrInfo = { ...READY, checks: { ...READY.checks, failed: 1 } };
const CONFLICTS: PrInfo = { ...READY, mergeable: 'CONFLICTING' };

describe('worstBadge', () => {
  test.each([
    { name: 'no PRs', prs: [], want: undefined },
    { name: 'all ready', prs: [READY, READY], want: 'Ready to merge' },
    { name: 'a hand test over ready', prs: [READY, HAND_TEST], want: 'Needs you' },
    { name: 'running over a hand test', prs: [HAND_TEST, RUNNING], want: 'Checks running' },
    { name: 'failing over running', prs: [RUNNING, FAILING, READY], want: 'Checks failing' },
    { name: 'conflicts over failing', prs: [FAILING, CONFLICTS], want: 'Conflicts' },
  ])('$name', ({ prs, want }) => {
    // given
    // when
    const badge = worstBadge(prs);
    // then
    expect(badge?.text).toBe(want);
  });
});
