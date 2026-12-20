import type { PrInfo } from '@shared/types/github/prInfo';
import { describe, expect, test } from 'vitest';
import { prBadge } from './prBadge';

function pr(overrides: Partial<PrInfo> = {}): PrInfo {
  return {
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
    checks: { passed: 3, failed: 0, pending: 0, total: 3, runs: [] },
    ...overrides,
  };
}

describe('prBadge', () => {
  test.each([
    { name: 'merged', input: pr({ state: 'MERGED' }), expected: { tone: 'success', text: 'Merged' } },
    { name: 'closed', input: pr({ state: 'CLOSED' }), expected: null },
    { name: 'conflicting', input: pr({ mergeable: 'CONFLICTING' }), expected: { tone: 'danger', text: 'Conflicts' } },
    {
      name: 'failing checks',
      input: pr({ checks: { passed: 2, failed: 1, pending: 0, total: 3, runs: [] } }),
      expected: { tone: 'danger', text: 'Checks failing' },
    },
    {
      name: 'running checks',
      input: pr({ checks: { passed: 2, failed: 0, pending: 1, total: 3, runs: [] } }),
      expected: { tone: 'info', text: 'Checks running' },
    },
    { name: 'a hand test', input: pr({ needsTaylor: 'try it' }), expected: { tone: 'warning', text: 'Needs you' } },
    { name: 'green', input: pr(), expected: { tone: 'success', text: 'Ready to merge' } },
  ])('$name', ({ input, expected }) => {
    // given
    const info = input;
    // when
    const badge = prBadge(info);
    // then
    expect(badge).toEqual(expected);
  });
});
