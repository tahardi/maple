import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Runner } from '@main/app/preflight';
import { appLogger } from '@main/app/log/log';
import { VIBE_POLL_MS, watchVibe } from './watchVibe';

const COUNTS: Record<string, string> = {
  'repos/tahardi/maple/compare/abc123...vibe': '3\n',
  'repos/tahardi/dotclaude/compare/def456...vibe': '2\n',
  'repos/tahardi/dotclaude/compare/main...vibe': '5\n',
  'repos/tahardi/maple/compare/abc123...main': '4\n',
  'repos/tahardi/dotclaude/compare/def456...main': '1\n',
};

function runner() {
  return vi.fn<Runner>((_cmd, args) => Promise.resolve({ code: 0, stdout: COUNTS[args[1]] ?? '0\n', stderr: '' }));
}

const installed = () => Promise.resolve('def456');

describe('watchVibe', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  test('reports maple and dotclaude counts at once and every minute', async () => {
    // given
    const run = runner();
    const onMoves = vi.fn();
    // when
    const stop = watchVibe({ run, mapleSha: 'abc123', dotclaudeCommit: installed }, onMoves);
    await vi.advanceTimersByTimeAsync(0);
    const first = onMoves.mock.calls.length;
    await vi.advanceTimersByTimeAsync(VIBE_POLL_MS);
    // then
    expect(first).toBe(1);
    expect(onMoves).toHaveBeenCalledTimes(2);
    expect(onMoves).toHaveBeenLastCalledWith({ maple: 3, dotclaude: 2 });
    stop();
  });

  test('compares the base with the head it is given', async () => {
    // given
    const run = runner();
    const onMoves = vi.fn();
    // when
    const stop = watchVibe({ run, mapleSha: 'abc123', dotclaudeCommit: installed, head: 'main' }, onMoves);
    await vi.advanceTimersByTimeAsync(0);
    // then
    expect(onMoves).toHaveBeenCalledWith({ maple: 4, dotclaude: 1 });
    stop();
  });

  test('compares dotclaude with main when no vibe is installed', async () => {
    // given
    const run = runner();
    const onMoves = vi.fn();
    // when
    const stop = watchVibe({ run, mapleSha: 'abc123', dotclaudeCommit: () => Promise.resolve(null) }, onMoves);
    await vi.advanceTimersByTimeAsync(0);
    // then
    expect(onMoves).toHaveBeenCalledWith({ maple: 3, dotclaude: 5 });
    stop();
  });

  test('reports no dotclaude commits when there is no commit file to read', async () => {
    // given
    const run = runner();
    const onMoves = vi.fn();
    // when
    const stop = watchVibe({ run, mapleSha: 'abc123', dotclaudeCommit: null }, onMoves);
    await vi.advanceTimersByTimeAsync(0);
    // then
    expect(onMoves).toHaveBeenCalledWith({ maple: 3, dotclaude: 0 });
    expect(run).toHaveBeenCalledOnce();
    stop();
  });

  test('skips maple when the build sha is unknown', async () => {
    // given
    const run = runner();
    const onMoves = vi.fn();
    // when
    const stop = watchVibe({ run, mapleSha: 'unknown', dotclaudeCommit: installed }, onMoves);
    await vi.advanceTimersByTimeAsync(0);
    // then
    expect(onMoves).toHaveBeenCalledWith({ maple: 0, dotclaude: 2 });
    expect(run).toHaveBeenCalledOnce();
    stop();
  });

  test('skips a tick while a check is still running', async () => {
    // given
    const run = vi.fn<Runner>(() => new Promise(() => undefined));
    const onMoves = vi.fn();
    // when
    const stop = watchVibe({ run, mapleSha: 'abc123', dotclaudeCommit: null }, onMoves);
    await vi.advanceTimersByTimeAsync(VIBE_POLL_MS * 3);
    // then
    expect(run).toHaveBeenCalledOnce();
    expect(onMoves).not.toHaveBeenCalled();
    stop();
  });

  test('logs and keeps polling after a check fails', async () => {
    // given
    const warn = vi.spyOn(appLogger, 'warn').mockImplementation(() => undefined);
    const run = vi
      .fn<Runner>()
      .mockResolvedValueOnce({ code: 1, stdout: '', stderr: 'HTTP 502' })
      .mockResolvedValue({ code: 0, stdout: '1\n', stderr: '' });
    const onMoves = vi.fn();
    // when
    const stop = watchVibe({ run, mapleSha: 'abc123', dotclaudeCommit: null }, onMoves);
    await vi.advanceTimersByTimeAsync(0);
    const afterFailure = onMoves.mock.calls.length;
    await vi.advanceTimersByTimeAsync(VIBE_POLL_MS);
    // then
    expect(afterFailure).toBe(0);
    expect(warn).toHaveBeenCalledWith('app', 'failed', {
      operation: 'watchVibe',
      error: 'comparing tahardi/maple vibe: HTTP 502',
    });
    expect(onMoves).toHaveBeenCalledWith({ maple: 1, dotclaude: 0 });
    stop();
  });

  test('logs and keeps polling after reading the dotclaude commit fails', async () => {
    // given
    const warn = vi.spyOn(appLogger, 'warn').mockImplementation(() => undefined);
    const dotclaudeCommit = vi
      .fn<() => Promise<string | null>>()
      .mockRejectedValueOnce(new Error('EISDIR'))
      .mockResolvedValue('def456');
    const onMoves = vi.fn();
    // when
    const stop = watchVibe({ run: runner(), mapleSha: 'abc123', dotclaudeCommit }, onMoves);
    await vi.advanceTimersByTimeAsync(0);
    const afterFailure = onMoves.mock.calls.length;
    await vi.advanceTimersByTimeAsync(VIBE_POLL_MS);
    // then
    expect(afterFailure).toBe(0);
    expect(warn).toHaveBeenCalledWith('app', 'failed', { operation: 'watchVibe', error: 'EISDIR' });
    expect(onMoves).toHaveBeenCalledWith({ maple: 3, dotclaude: 2 });
    stop();
  });

  test('the stop function ends polling', async () => {
    // given
    const run = runner();
    const onMoves = vi.fn();
    const stop = watchVibe({ run, mapleSha: 'abc123', dotclaudeCommit: null }, onMoves);
    await vi.advanceTimersByTimeAsync(0);
    // when
    stop();
    await vi.advanceTimersByTimeAsync(VIBE_POLL_MS * 3);
    // then
    expect(run).toHaveBeenCalledOnce();
    expect(onMoves).toHaveBeenCalledOnce();
  });
});
