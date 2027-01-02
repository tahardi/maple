import { describe, expect, test } from 'vitest';
import type { XenaStatus } from '@shared/types/app/xenaStatus';
import { withVmLink } from './withVmLink';

const NOW = '2026-12-29T12:00:30.000Z';
const CHECKED = '2026-12-29T12:00:00.000Z';
const PROBLEM = "Maple can't reach the VM: nothing answers on port 22";
const VERSIONS = { xena: '1.2.0', dotclaude: 'abc123', claudeCode: '2.1.0' };

const green: XenaStatus = { red: false, reasons: [], checkedAt: CHECKED };
const red: XenaStatus = { red: true, reasons: ['VM network is cut'], checkedAt: CHECKED, vmVersions: VERSIONS };

describe('withVmLink', () => {
  test.each<{ name: string; status: XenaStatus | null; problem: string | null; want: XenaStatus | null }>([
    { name: 'no problem keeps a status', status: red, problem: null, want: red },
    { name: 'no problem keeps null', status: null, problem: null, want: null },
    {
      name: 'a problem turns a green status red',
      status: green,
      problem: PROBLEM,
      want: { red: true, reasons: [PROBLEM], checkedAt: CHECKED },
    },
    {
      name: 'a problem goes before a red status reasons',
      status: red,
      problem: PROBLEM,
      want: { red: true, reasons: [PROBLEM, 'VM network is cut'], checkedAt: CHECKED, vmVersions: VERSIONS },
    },
    {
      name: 'a problem with no status',
      status: null,
      problem: PROBLEM,
      want: { red: true, reasons: [PROBLEM], checkedAt: NOW },
    },
  ])('merges the VM link problem into the Xena status: $name', ({ status, problem, want }) => {
    // given
    const input = status;
    // when
    const got = withVmLink(input, problem, NOW);
    // then
    expect(got).toEqual(want);
  });
});
