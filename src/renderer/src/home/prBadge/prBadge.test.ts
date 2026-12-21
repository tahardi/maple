import type { PrInfo } from '@shared/types/github/prInfo';
import { prBadge } from './prBadge';

const checks = (counts: Partial<PrInfo['checks']>): PrInfo['checks'] => ({
  passed: 3,
  failed: 0,
  pending: 0,
  total: 3,
  runs: [],
  ...counts,
});

const pr = (overrides: Partial<PrInfo>): PrInfo => ({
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
  checks: checks({}),
  ...overrides,
});

describe('prBadge', () => {
  test.each([
    { name: 'merged', info: pr({ state: 'MERGED' }), want: { tone: 'success', text: 'Merged' } },
    { name: 'closed', info: pr({ state: 'CLOSED' }), want: null },
    {
      name: 'conflicting',
      info: pr({ mergeable: 'CONFLICTING', checks: checks({ failed: 1 }) }),
      want: { tone: 'danger', text: 'Conflicts' },
    },
    {
      name: 'failing checks',
      info: pr({ checks: checks({ failed: 1, pending: 1 }) }),
      want: { tone: 'danger', text: 'Checks failing' },
    },
    {
      name: 'running checks',
      info: pr({ checks: checks({ pending: 1 }), needsTaylor: 'try it' }),
      want: { tone: 'info', text: 'Checks running' },
    },
    { name: 'a hand test', info: pr({ needsTaylor: 'try it' }), want: { tone: 'warning', text: 'Needs you' } },
    { name: 'green', info: pr({}), want: { tone: 'success', text: 'Ready to merge' } },
  ])('$name', ({ info, want }) => {
    // given
    // when
    const badge = prBadge(info);
    // then
    expect(badge).toEqual(want);
  });
});
