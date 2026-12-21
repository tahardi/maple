import { describe, expect, test, vi } from 'vitest';
import type { Dot } from '@shared/types/tabs/dot';
import type { TabStatus } from '@shared/types/tabs/tabStatus';
import { restartIdleSessions } from './restartIdleSessions';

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
    const got = await restartIdleSessions({ restart }, statuses);
    // then
    expect(got).toEqual({ restarted: 2, busy: 2 });
    expect(restart.mock.calls).toEqual([['a'], ['c']]);
  });
});
