import { describe, expect, test, vi } from 'vitest';
import type { Dot } from '@shared/types/tabs/dot';
import type { TabStatus } from '@shared/types/tabs/tabStatus';
import { restartIdleSessions } from './restartIdleSessions';

const { warn } = vi.hoisted(() => ({ warn: vi.fn() }));

vi.mock('@main/app/log/log', () => ({ appLogger: { info: vi.fn(), warn, error: vi.fn() } }));

function status(tabId: string, dot: Dot, sessionAlive = true): TabStatus {
  return { tabId, dot, sessionAlive, exitCode: null, resumeFailed: false, sync: null };
}

describe('restartIdleSessions', () => {
  test('restarts running sessions that are not working or waiting on you', async () => {
    // given
    const restart = vi.fn<(tabId: string) => Promise<void>>(() => Promise.resolve());
    const statuses = [
      status('a', 'idle'),
      status('b', 'working'),
      status('c', 'ready'),
      status('d', 'waiting'),
      status('e', 'idle', false),
    ];
    // when
    const got = await restartIdleSessions({ restart }, () => statuses);
    // then
    expect(got).toEqual({ restarted: 2, busy: 2, failed: 0 });
    expect(restart.mock.calls).toEqual([['a'], ['c']]);
  });

  test('leaves alone a session that starts working while earlier ones restart', async () => {
    // given
    let statuses = [status('a', 'idle'), status('b', 'idle')];
    const restart = vi.fn<(tabId: string) => Promise<void>>(() => {
      statuses = [status('a', 'idle'), status('b', 'working')];
      return Promise.resolve();
    });
    // when
    const got = await restartIdleSessions({ restart }, () => statuses);
    // then
    expect(got).toEqual({ restarted: 1, busy: 1, failed: 0 });
    expect(restart.mock.calls).toEqual([['a']]);
  });

  test('keeps restarting the rest when one restart fails', async () => {
    // given
    const restart = vi.fn<(tabId: string) => Promise<void>>((tabId) =>
      tabId === 'b' ? Promise.reject(new Error('requiring tab b: closed')) : Promise.resolve(),
    );
    const statuses = [status('a', 'idle'), status('b', 'idle'), status('c', 'idle')];
    // when
    const got = await restartIdleSessions({ restart }, () => statuses);
    // then
    expect(got).toEqual({ restarted: 2, busy: 0, failed: 1 });
    expect(restart.mock.calls).toEqual([['a'], ['b'], ['c']]);
    expect(warn).toHaveBeenCalledExactlyOnceWith('session', 'failed', {
      operation: 'restartIdleSessions',
      tabId: 'b',
      error: 'requiring tab b: closed',
    });
  });
});
