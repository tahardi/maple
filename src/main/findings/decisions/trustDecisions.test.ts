import { describe, expect, test } from 'vitest';
import type { Finding } from '@shared/types/findings/finding';
import type { FindingsFile } from '@shared/types/findings/findingsFile';
import type { StoredDecision } from './storedDecision';
import { findingFingerprint } from './findingFingerprint';
import { trustDecisions } from './trustDecisions';

const decision = { kind: 'accept-risk' as const, reason: 'local only', decidedAt: '2026-11-13T12:00:00.000Z' };
const identity = { kind: 'code' as const, class: 'xss', file: 'a.ts', hash: '0123456789abcdef' };

function finding(overrides: Partial<Finding> = {}): Finding {
  return {
    id: 'F1',
    identity,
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

const fingerprint = findingFingerprint(finding());
const applied = { at: '2026-11-14T12:00:00.000Z', commit: 'abc1234', cardKey: null };
const stored = { at: '2026-11-13T12:00:00.000Z', commit: null, cardKey: 'MPL-9' };

function file(findings: Finding[]): FindingsFile {
  return { version: 1, card: 'MPL-1', round: 1, headSha: 'a', updatedAt: '', resume: null, findings };
}

describe('trustDecisions', () => {
  test.each<{ name: string; found: Finding; stored: StoredDecision[]; want: Finding }>([
    {
      name: 'ignores a decision and override Maple never recorded',
      found: finding({ decision, severityOverride: 'low' }),
      stored: [],
      want: finding({ handedOver: false }),
    },
    {
      name: 'uses the recorded decision and override',
      found: finding(),
      stored: [
        { id: 'F1', identity, decision, severityOverride: 'low', fingerprint, handedOver: false, applied: null },
      ],
      want: finding({ decision, severityOverride: 'low', handedOver: false }),
    },
    {
      name: 'ignores a record whose finding text changed',
      found: finding({ title: 'rewritten' }),
      stored: [
        { id: 'F1', identity, decision, severityOverride: 'low', fingerprint, handedOver: false, applied: null },
      ],
      want: finding({ title: 'rewritten', handedOver: false }),
    },
    {
      name: 'ignores a record saved before fingerprints',
      found: finding(),
      stored: [
        { id: 'F1', identity, decision, severityOverride: 'low', fingerprint: null, handedOver: false, applied: null },
      ],
      want: finding({ handedOver: false }),
    },
    {
      name: 'replaces a decision the file changed',
      found: finding({ decision: { ...decision, kind: 'not-real' } }),
      stored: [{ id: 'F1', identity, decision, severityOverride: null, fingerprint, handedOver: false, applied: null }],
      want: finding({ decision, handedOver: false }),
    },
    {
      name: 'copies the handover from the record',
      found: finding(),
      stored: [{ id: 'F1', identity, decision, severityOverride: null, fingerprint, handedOver: true, applied: null }],
      want: finding({ decision, handedOver: true }),
    },
    {
      name: 'ignores a handedOver in the findings file',
      found: finding({ handedOver: true }),
      stored: [{ id: 'F1', identity, decision, severityOverride: null, fingerprint, handedOver: false, applied: null }],
      want: finding({ decision, handedOver: false }),
    },
    {
      name: 'ignores a record whose finding now has another identity',
      found: finding({ identity: { ...identity, hash: 'fedcba9876543210' } }),
      stored: [
        { id: 'F1', identity, decision, severityOverride: 'low', fingerprint, handedOver: false, applied: null },
      ],
      want: finding({ identity: { ...identity, hash: 'fedcba9876543210' }, handedOver: false }),
    },
    {
      name: 'ignores a record for another id',
      found: finding({ id: 'F2' }),
      stored: [
        { id: 'F1', identity, decision, severityOverride: 'low', fingerprint, handedOver: false, applied: null },
      ],
      want: finding({ id: 'F2', handedOver: false }),
    },
    {
      name: 'shows the applied mark Maple stored',
      found: finding(),
      stored: [
        { id: 'F1', identity, decision, severityOverride: null, fingerprint, handedOver: true, applied: stored },
      ],
      want: finding({ decision, handedOver: true, applied: stored }),
    },
    {
      name: 'takes the file mark for a handed-over finding',
      found: finding({ applied }),
      stored: [{ id: 'F1', identity, decision, severityOverride: null, fingerprint, handedOver: true, applied: null }],
      want: finding({ decision, handedOver: true, applied }),
    },
    {
      name: 'ignores the file mark on a finding never handed over',
      found: finding({ applied }),
      stored: [{ id: 'F1', identity, decision, severityOverride: null, fingerprint, handedOver: false, applied: null }],
      want: finding({ decision, handedOver: false }),
    },
    {
      name: 'ignores the file mark on a finding with no record',
      found: finding({ applied }),
      stored: [],
      want: finding({ handedOver: false }),
    },
    {
      name: 'prefers the stored mark over a different file mark',
      found: finding({ applied }),
      stored: [
        { id: 'F1', identity, decision, severityOverride: null, fingerprint, handedOver: true, applied: stored },
      ],
      want: finding({ decision, handedOver: true, applied: stored }),
    },
    {
      name: 'keeps the stored mark when the file drops it',
      found: finding({ applied: null }),
      stored: [
        { id: 'F1', identity, decision, severityOverride: null, fingerprint, handedOver: true, applied: stored },
      ],
      want: finding({ decision, handedOver: true, applied: stored }),
    },
  ])('$name', ({ found, stored, want }) => {
    // given
    const read = file([found]);
    // when
    const got = trustDecisions(read, stored);
    // then
    expect(got).toEqual(file([want]));
  });
});
