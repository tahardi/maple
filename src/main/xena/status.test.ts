import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Runner as CommandRunner } from '@main/app/preflight';
import { appLogger, type Logger } from '@main/app/log/log';
import { XENA_STATUS_MS, watchXenaStatus, xenaStatus } from './status';

const checkedAt = '2026-11-29T12:00:00.000Z';
const now = () => new Date(checkedAt);

type Body = {
  version: number;
  cut: boolean;
  health: { name: string; ok: boolean; detail: string }[];
  alerts: { time: string; rule: string; severity: string }[];
  guard: { last_run: string; passed: boolean };
  audit: { last_run: string; drift: number };
};

const fine: Body = {
  version: 1,
  cut: false,
  health: [
    { name: 'xena-proxy', ok: true, detail: 'active' },
    { name: 'vm', ok: true, detail: 'running' },
  ],
  alerts: [],
  guard: { last_run: '2026-11-20T02:00:00Z', passed: true },
  audit: { last_run: '2026-11-20T03:00:00Z', drift: 0 },
};

const alert = { time: '2026-11-29T11:00:00Z', rule: 'egress', severity: 'high' };

function runner(stdout: string, code = 0, stderr = ''): CommandRunner {
  return vi.fn<CommandRunner>(() => Promise.resolve({ code, stdout, stderr }));
}

function fakeLogger(): Logger {
  return { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
}

describe('xenaStatus', () => {
  test('runs xena status --json on the desktop', async () => {
    // given
    const run = runner(JSON.stringify(fine));
    // when
    await xenaStatus(run, fakeLogger(), now);
    // then
    expect(run).toHaveBeenCalledWith('xena', ['status', '--json'], undefined, 20_000);
  });

  test.each<{ name: string; body: Body; reasons: string[] }>([
    { name: 'all is fine', body: fine, reasons: [] },
    { name: 'the network is cut', body: { ...fine, cut: true }, reasons: ['VM network is cut'] },
    {
      name: 'a service is down',
      body: { ...fine, health: [{ name: 'xena-proxy', ok: false, detail: 'inactive' }] },
      reasons: ['xena-proxy is down: inactive'],
    },
    {
      name: 'a service is down with no detail',
      body: { ...fine, health: [{ name: 'xena-proxy', ok: false, detail: '' }] },
      reasons: ['xena-proxy is down'],
    },
    {
      name: 'the VM is shut off but healthy',
      body: { ...fine, health: [{ name: 'vm', ok: true, detail: 'shut off' }] },
      reasons: [],
    },
    { name: 'one alert is open', body: { ...fine, alerts: [alert] }, reasons: ['1 open alert'] },
    { name: 'two alerts are open', body: { ...fine, alerts: [alert, alert] }, reasons: ['2 open alerts'] },
    {
      name: 'Xena reports the guard as failed',
      body: { ...fine, health: [{ name: 'guard', ok: false, detail: 'last run failed' }] },
      reasons: ['guard is down: last run failed'],
    },
    {
      name: 'a failed guard without a guard health entry',
      body: { ...fine, guard: { last_run: '2026-11-20T02:00:00Z', passed: false } },
      reasons: [],
    },
    {
      name: 'the guard never ran',
      body: { ...fine, guard: { last_run: '', passed: false } },
      reasons: [],
    },
    {
      name: 'the audit found one drift',
      body: { ...fine, audit: { last_run: '2026-11-20T03:00:00Z', drift: 1 } },
      reasons: ['audit found 1 drift'],
    },
    {
      name: 'the audit found three drifts',
      body: { ...fine, audit: { last_run: '2026-11-20T03:00:00Z', drift: 3 } },
      reasons: ['audit found 3 drifts'],
    },
    {
      name: 'several things are wrong',
      body: {
        ...fine,
        cut: true,
        health: [{ name: 'xena-proxy', ok: false, detail: 'inactive' }],
        alerts: [alert, alert],
        guard: { last_run: '2026-11-20T02:00:00Z', passed: false },
        audit: { last_run: '2026-11-20T03:00:00Z', drift: 3 },
      },
      reasons: ['VM network is cut', 'xena-proxy is down: inactive', '2 open alerts', 'audit found 3 drifts'],
    },
  ])('is red when $name', async ({ body, reasons }) => {
    // given
    const run = runner(JSON.stringify(body));
    // when
    const got = await xenaStatus(run, fakeLogger(), now);
    // then
    expect(got).toEqual({ red: reasons.length > 0, reasons, checkedAt });
  });

  test('reads the versions the VM runs', async () => {
    // given
    const versions = { xena: 'v0.5.64', dotclaude: 'a699dcb', claude_code: '2.1.346' };
    const run = runner(JSON.stringify({ ...fine, vm_versions: versions }));
    // when
    const got = await xenaStatus(run, fakeLogger(), now);
    // then
    expect(got.vmVersions).toEqual({ xena: 'v0.5.64', dotclaude: 'a699dcb', claudeCode: '2.1.346' });
  });

  test('reads the VM recipe check', async () => {
    // given
    const detail = 'update in place with make vm-update: dotclaude';
    const health = [...fine.health, { name: 'vm-recipe', ok: false, detail }];
    const run = runner(JSON.stringify({ ...fine, health }));
    // when
    const got = await xenaStatus(run, fakeLogger(), now);
    // then
    expect(got.vmRecipe).toEqual({ ok: false, detail });
  });

  test('leaves out the VM recipe when Xena has no vm-recipe check', async () => {
    // given
    const run = runner(JSON.stringify({ ...fine, vm_versions: null }));
    // when
    const got = await xenaStatus(run, fakeLogger(), now);
    // then
    expect(got).not.toHaveProperty('vmRecipe');
    expect(got).not.toHaveProperty('vmVersions');
  });

  test('is red when xena is missing', async () => {
    // given
    const run = runner('', 127, 'spawn xena ENOENT');
    // when
    const got = await xenaStatus(run, fakeLogger(), now);
    // then
    expect(got).toEqual({ red: true, reasons: ['xena is not installed'], checkedAt });
  });

  test('is red when the check times out', async () => {
    // given
    const run = runner('', 1, 'timing out after 20000ms');
    // when
    const got = await xenaStatus(run, fakeLogger(), now);
    // then
    expect(got).toEqual({ red: true, reasons: ['xena status timed out'], checkedAt });
  });

  test('is red on an unknown version', async () => {
    // given
    const run = runner(JSON.stringify({ version: 2 }));
    // when
    const got = await xenaStatus(run, fakeLogger(), now);
    // then
    expect(got).toEqual({ red: true, reasons: ['reading xena status: unknown version 2'], checkedAt });
  });

  test('reads the status even when xena exits non-zero', async () => {
    // given
    const run = runner(JSON.stringify({ ...fine, cut: true }), 1, 'boom');
    // when
    const got = await xenaStatus(run, fakeLogger(), now);
    // then
    expect(got).toEqual({ red: true, reasons: ['VM network is cut'], checkedAt });
  });

  test.each([
    { name: 'text', stdout: 'oops' },
    { name: 'JSON with no version', stdout: '{}' },
    { name: 'a version 1 body with the wrong shape', stdout: JSON.stringify({ version: 1, cut: 'no' }) },
  ])('is red on unreadable output: $name', async ({ stdout }) => {
    // given
    const run = runner(stdout, 1, 'boom');
    const logger = fakeLogger();
    // when
    const got = await xenaStatus(run, logger, now);
    // then
    expect(got).toEqual({ red: true, reasons: ['reading xena status: unreadable output'], checkedAt });
    expect(logger.warn).toHaveBeenCalledWith('app', 'failed', { operation: 'xenaStatus', code: 1, stderr: 'boom' });
  });
});

describe('watchXenaStatus', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  test('reports a status at once and every thirty seconds', async () => {
    // given
    const run = runner(JSON.stringify(fine));
    const onStatus = vi.fn();
    // when
    const stop = watchXenaStatus(run, onStatus);
    await vi.advanceTimersByTimeAsync(0);
    const first = onStatus.mock.calls.length;
    await vi.advanceTimersByTimeAsync(XENA_STATUS_MS);
    // then
    expect(first).toBe(1);
    expect(onStatus).toHaveBeenCalledTimes(2);
    stop();
  });

  test('skips a tick while a check is still running', async () => {
    // given
    const run = vi.fn<CommandRunner>(() => new Promise(() => undefined));
    const onStatus = vi.fn();
    // when
    const stop = watchXenaStatus(run, onStatus);
    await vi.advanceTimersByTimeAsync(XENA_STATUS_MS * 3);
    // then
    expect(run).toHaveBeenCalledOnce();
    expect(onStatus).not.toHaveBeenCalled();
    stop();
  });

  test('keeps polling after a check fails', async () => {
    // given
    const warn = vi.spyOn(appLogger, 'warn').mockImplementation(() => undefined);
    const run = vi
      .fn<CommandRunner>()
      .mockRejectedValueOnce(new Error('spawning xena: broken'))
      .mockResolvedValue({ code: 0, stdout: JSON.stringify(fine), stderr: '' });
    const onStatus = vi.fn();
    // when
    const stop = watchXenaStatus(run, onStatus);
    await vi.advanceTimersByTimeAsync(0);
    const afterFailure = onStatus.mock.calls.length;
    await vi.advanceTimersByTimeAsync(XENA_STATUS_MS);
    // then
    expect(afterFailure).toBe(0);
    expect(warn).toHaveBeenCalledWith('app', 'failed', {
      operation: 'watchXenaStatus',
      error: 'spawning xena: broken',
    });
    expect(run).toHaveBeenCalledTimes(2);
    expect(onStatus).toHaveBeenCalledOnce();
    stop();
  });

  test('the stop function ends polling', async () => {
    // given
    const run = runner(JSON.stringify(fine));
    const onStatus = vi.fn();
    const stop = watchXenaStatus(run, onStatus);
    await vi.advanceTimersByTimeAsync(0);
    // when
    stop();
    await vi.advanceTimersByTimeAsync(XENA_STATUS_MS * 3);
    // then
    expect(run).toHaveBeenCalledOnce();
    expect(onStatus).toHaveBeenCalledOnce();
  });
});
