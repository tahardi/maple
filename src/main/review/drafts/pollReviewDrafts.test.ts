import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { ExecResult } from '@main/remote/runner';
import { fakeRunner } from '@main/testing/fakeRunner';
import { pollReviewDrafts } from './pollReviewDrafts';

const DIR = '/home/dev/.local/state/maple/reviews';

function result(stdout: string): ExecResult {
  return { stdout, stderr: '', code: 0 };
}

function queued(...results: ExecResult[]) {
  const exec = vi.fn<(cmd: string[], opts?: { cwd?: string }) => Promise<ExecResult>>();
  for (const next of results) {
    exec.mockResolvedValueOnce(next);
  }
  return exec;
}

describe('pollReviewDrafts', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('runs the listing command', async () => {
    // given
    const exec = queued(result(''));

    // when
    pollReviewDrafts(fakeRunner({ exec }), DIR, vi.fn());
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

  test('calls onChange when the listing changes', async () => {
    // given
    const exec = queued(result('a'), result('a'), result('b'));
    const onChange = vi.fn();

    // when
    pollReviewDrafts(fakeRunner({ exec }), DIR, onChange);
    await vi.advanceTimersByTimeAsync(11000);

    // then
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(exec).toHaveBeenCalledTimes(3);
  });
});
