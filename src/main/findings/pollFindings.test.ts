import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { ExecResult } from '@main/remote/runner';
import { fakeRunner } from '@main/testing/fakeRunner';
import { pollFindings } from './pollFindings';

const DIR = '/home/dev/.local/state/maple/findings';

function result(stdout: string, code = 0): ExecResult {
  return { stdout, stderr: '', code };
}

function queued(...results: ExecResult[]) {
  const exec = vi.fn<(cmd: string[], opts?: { cwd?: string }) => Promise<ExecResult>>();
  for (const next of results) {
    exec.mockResolvedValueOnce(next);
  }
  return exec;
}

describe('pollFindings', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('calls onChange when the listing changes', async () => {
    // given
    const exec = queued(result('a'), result('a'), result('b'));
    const onChange = vi.fn();

    // when
    pollFindings(fakeRunner({ exec }), DIR, onChange);
    await vi.advanceTimersByTimeAsync(11000);

    // then
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(exec).toHaveBeenCalledTimes(3);
  });

  test('does not call onChange on the first poll', async () => {
    // given
    const exec = queued(result('a'));
    const onChange = vi.fn();

    // when
    pollFindings(fakeRunner({ exec }), DIR, onChange);
    await vi.advanceTimersByTimeAsync(0);

    // then
    expect(exec).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });

  test.each([
    { name: 'a non-zero exit', fail: (exec: ReturnType<typeof queued>) => exec.mockResolvedValueOnce(result('', 1)) },
    { name: 'a rejection', fail: (exec: ReturnType<typeof queued>) => exec.mockRejectedValueOnce(new Error('ssh')) },
  ])('does not call onChange on $name and does on a later change', async ({ fail }) => {
    // given
    const exec = queued(result('a'));
    fail(exec);
    exec.mockResolvedValueOnce(result('b'));
    const onChange = vi.fn();

    // when
    pollFindings(fakeRunner({ exec }), DIR, onChange);
    await vi.advanceTimersByTimeAsync(5000);
    const afterFailure = onChange.mock.calls.length;
    await vi.advanceTimersByTimeAsync(5000);

    // then
    expect(afterFailure).toBe(0);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  test('skips a tick while a read is in flight', async () => {
    // given
    const exec = vi.fn(() => new Promise<ExecResult>(() => undefined));
    const onChange = vi.fn();

    // when
    pollFindings(fakeRunner({ exec }), DIR, onChange);
    await vi.advanceTimersByTimeAsync(15000);

    // then
    expect(exec).toHaveBeenCalledTimes(1);
  });

  test('runs the listing command', async () => {
    // given
    const exec = queued(result(''));

    // when
    pollFindings(fakeRunner({ exec }), DIR, vi.fn());
    await vi.advanceTimersByTimeAsync(0);

    // then
    expect(exec).toHaveBeenCalledWith([
      'find',
      DIR,
      '-mindepth',
      '1',
      '-maxdepth',
      '1',
      '-name',
      '*.json',
      '-printf',
      '%f\\0%s\\0%T@\\0',
    ]);
  });

  test('stops polling once stopped', async () => {
    // given
    const exec = queued(result('a'), result('b'), result('c'));
    const onChange = vi.fn();
    const stop = pollFindings(fakeRunner({ exec }), DIR, onChange);
    await vi.advanceTimersByTimeAsync(0);

    // when
    stop();
    await vi.advanceTimersByTimeAsync(15000);

    // then
    expect(exec).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });
});
