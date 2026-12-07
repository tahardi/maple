import type { Fetched } from '@shared/types/app/fetched';
import type { FindingsFile } from '@shared/types/findings/findingsFile';
import { finding, findingsFile } from '@renderer/testing/findingsFixture';
import { findingsLabel } from './findingsLabel';

const decided = { kind: 'not-real' as const, reason: null, decidedAt: '2026-11-12T12:00:00.000Z' };

function fetched(file: FindingsFile | null, error: string | null = null): Fetched<FindingsFile> {
  return { data: file, error, fetchedAt: null };
}

describe('findingsLabel', () => {
  test.each([
    { name: 'one undecided', findings: fetched(findingsFile([finding()])), want: 'Findings (1)' },
    {
      name: 'two undecided',
      findings: fetched(findingsFile([finding(), finding({ id: 'F2' })])),
      want: 'Findings (2)',
    },
    {
      name: 'all decided',
      findings: fetched(findingsFile([finding({ decision: decided }), finding({ id: 'F2', decision: decided })])),
      want: 'Findings (2)',
    },
    { name: 'no findings', findings: fetched(findingsFile([])), want: null },
    { name: 'no file', findings: fetched(null), want: null },
    {
      name: 'a file that cannot be read',
      findings: fetched(null, 'reading findings: MPL-1.json is from a newer Maple'),
      want: "Findings can't be read",
    },
  ])('reads $want for $name', ({ findings, want }) => {
    // given
    // when
    const got = findingsLabel(findings);
    // then
    expect(got).toBe(want);
  });
});
