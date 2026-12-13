import { describe, expect, test } from 'vitest';
import type { Finding } from '@shared/types/findings/finding';
import type { FindingDecision } from '@shared/types/findings/findingDecision';
import { suggestedDecision } from './suggestedDecision';

const decision: FindingDecision = { kind: 'fix-now', reason: null, decidedAt: '2026-11-16T12:00:00.000Z' };
const applied = { at: '2026-11-16T12:30:00.000Z', commit: 'abc1234', cardKey: null };

function finding(overrides: Partial<Finding> = {}): Finding {
  return {
    id: 'F1',
    identity: { kind: 'code', class: 'xss', file: 'a.ts', hash: '0123456789abcdef' },
    line: 1,
    severity: 'high',
    sources: [],
    title: 't',
    what: '',
    how: '',
    impact: '',
    defense: '',
    chips: [],
    applied: null,
    decision: null,
    severityOverride: null,
    ...overrides,
  };
}

describe('suggestedDecision', () => {
  test.each([
    {
      name: 'an undecided finding with a suggestion',
      given: finding({ recommend: { decision: 'fix-later', why: 'Big.' } }),
      want: { kind: 'fix-later', reason: null },
    },
    {
      name: 'a suggested accept risk',
      given: finding({ recommend: { decision: 'accept-risk', why: 'Only Taylor can reach it.' } }),
      want: { kind: 'accept-risk', reason: 'Only Taylor can reach it.' },
    },
    { name: 'a finding with no suggestion', given: finding(), want: null },
    {
      name: 'a decided finding',
      given: finding({ decision, recommend: { decision: 'fix-later', why: 'Big.' } }),
      want: null,
    },
    {
      name: 'an applied finding',
      given: finding({ applied, recommend: { decision: 'fix-later', why: 'Big.' } }),
      want: null,
    },
  ])('$name gives $want', ({ given, want }) => {
    // given
    // when
    const got = suggestedDecision(given);
    // then
    expect(got).toEqual(want);
  });
});
