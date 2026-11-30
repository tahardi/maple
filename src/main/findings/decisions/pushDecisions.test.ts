import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LocalRunner } from '@main/remote/localRunner';
import { fakeRunner } from '@main/testing/fakeRunner';
import { pushDecisions } from './pushDecisions';
import type { StoredDecision } from './storedDecision';

const decisions: StoredDecision[] = [
  {
    id: 'F1',
    identity: { kind: 'code', class: 'xss', file: 'a.ts', hash: '0' },
    decision: { kind: 'accept-risk', reason: 'local only', decidedAt: '2026-11-30T12:00:00.000Z' },
    severityOverride: 'low',
    fingerprint: 'abc',
    handedOver: false,
    applied: null,
  },
];

describe('pushDecisions', () => {
  let dir = '';

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'maple-push-decisions-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test('writes the record where the VM session reads it', async () => {
    // given
    // when
    await pushDecisions(new LocalRunner(), dir, 'MPL-1', decisions);
    // then
    expect(JSON.parse(await readFile(join(dir, 'MPL-1.json'), 'utf8'))).toEqual(decisions);
  });

  test('refuses a bad card key', async () => {
    // given
    // when
    const run = pushDecisions(new LocalRunner(), dir, 'x', decisions);
    // then
    await expect(run).rejects.toThrow('pushing decisions: bad card key x');
  });

  test('fails when the runner refuses', async () => {
    // given
    const runner = fakeRunner({ exec: vi.fn().mockResolvedValue({ stdout: '', stderr: 'denied', code: 1 }) });
    // when
    const run = pushDecisions(runner, dir, 'MPL-1', decisions);
    // then
    await expect(run).rejects.toThrow(/^pushing decisions: MPL-1\.json: writing /);
  });
});
