import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Runner as CommandRunner } from '@main/app/preflight';
import type { Logger } from '@main/app/log/log';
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
      name: 'the guard failed',
      body: { ...fine, guard: { last_run: '2026-11-20T02:00:00Z', passed: false } },
      reasons: ['guardrail suite failed'],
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
      reasons: [
        'VM network is cut',
        'xena-proxy is down: inactive',
        '2 open alerts',
        'guardrail suite failed',
        'audit found 3 drifts',
      ],
    },
  ])('is red when $name', async ({ body, reasons }) => {
    // given
    const run = runner(JSON.stringify(body));
    // when
    const got = await xenaStatus(run, fakeLogger(), now);
    // then
    expect(got).toEqual({ red: reasons.length > 0, reasons, checkedAt });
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

  test('is red on unreadable output', async () => {
    // given
    const run = runner('oops', 1, 'boom');
    const logger = fakeLogger();
    // when
    const got = await xenaStatus(run, logger, now);
    // then
    expect(got).toEqual({ red: true, reasons: ['reading xena status: unreadable output'], checkedAt });
    expect(logger.warn).toHaveBeenCalledWith('app', expect.any(String), expect.objectContaining({ stderr: 'boom' }));
  });
});

describe('watchXenaStatus', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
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
