import { beforeEach, describe, expect, test, vi } from 'vitest';
import { vaultWatcher } from './vaultWatcher';

const { watch } = vi.hoisted(() => {
  const stops = new Map<string, () => void>();
  const state = { changed: (): void => undefined };
  return {
    watch: {
      stops,
      state,
      watchWorktree: vi.fn((dir: string, cb: () => void) => {
        state.changed = cb;
        const stop = vi.fn();
        stops.set(dir, stop);
        return stop;
      }),
    },
  };
});

vi.mock('@main/git/worktreeWatcher', () => ({ watchWorktree: watch.watchWorktree }));

const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

function enospc(): never {
  throw new Error('ENOSPC: System limit for number of file watchers reached');
}

describe('vaultWatcher', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    watch.stops.clear();
  });

  test('calls onChange when the vault changes', () => {
    // given
    const onChange = vi.fn();
    vaultWatcher(onChange, logger)(['/vault']);
    // when
    watch.state.changed();
    // then
    expect(watch.watchWorktree).toHaveBeenCalledWith('/vault', onChange);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  test('watches every vault dir', () => {
    // given
    const watchVault = vaultWatcher(vi.fn(), logger);
    // when
    watchVault(['/personal', '/infra']);
    // then
    expect(watch.watchWorktree.mock.calls.map(([dir]) => dir)).toEqual(['/personal', '/infra']);
  });

  test('watching the same dirs twice watches each once', () => {
    // given
    const watchVault = vaultWatcher(vi.fn(), logger);
    // when
    watchVault(['/personal', '/infra']);
    watchVault(['/personal', '/infra']);
    // then
    expect(watch.watchWorktree).toHaveBeenCalledTimes(2);
  });

  test('a dir left out of the list stops its watcher', () => {
    // given
    const watchVault = vaultWatcher(vi.fn(), logger);
    watchVault(['/personal', '/infra']);
    // when
    watchVault(['/personal']);
    // then
    expect(watch.stops.get('/infra')).toHaveBeenCalledTimes(1);
    expect(watch.stops.get('/personal')).not.toHaveBeenCalled();
  });

  test('logs at warn when watching fails', () => {
    // given
    watch.watchWorktree.mockImplementationOnce(enospc);
    // when
    vaultWatcher(vi.fn(), logger)(['/vault']);
    // then
    expect(logger.warn).toHaveBeenCalledWith('vault', 'failed', {
      operation: 'watchWorktree',
      args: ['/vault'],
      error: 'ENOSPC: System limit for number of file watchers reached',
    });
  });

  test('a dir that failed to watch is tried again on the next list', () => {
    // given
    const watchVault = vaultWatcher(vi.fn(), logger);
    watch.watchWorktree.mockImplementationOnce(enospc);
    watchVault(['/vault']);
    // when
    watchVault(['/vault']);
    // then
    expect(watch.watchWorktree).toHaveBeenCalledTimes(2);
    expect(watch.watchWorktree).toHaveBeenLastCalledWith('/vault', expect.any(Function));
  });
});
