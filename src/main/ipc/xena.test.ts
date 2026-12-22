import { describe, expect, test, vi } from 'vitest';
import { authorizeChange } from '@main/app/config/authorizeChange';
import type { TabStatus } from '@shared/types/tabs/tabStatus';
import type { IpcDeps } from './index';
import { registerXena } from './xena';

type Handler = (event: unknown, ...args: unknown[]) => Promise<unknown>;

const { handle, saveXenaSettings } = vi.hoisted(() => ({
  handle: vi.fn<(channel: string, handler: Handler) => void>(),
  saveXenaSettings: vi.fn(() => Promise.resolve(null)),
}));

vi.mock('electron', () => ({ ipcMain: { handle } }));
vi.mock('@main/xena/xenaSettings', () => ({ readXenaSettings: vi.fn(), saveXenaSettings }));

describe('registerXena', () => {
  test('xena:saveSettings asks for the password and then a touch', async () => {
    // given
    registerXena({} as IpcDeps);
    const save = handle.mock.calls.find(([channel]) => channel === 'xena:saveSettings')?.[1];
    // when
    await save?.({}, 'inventory', { settings: {} });
    // then
    expect(saveXenaSettings).toHaveBeenCalledExactlyOnceWith('inventory', { settings: {} }, authorizeChange);
  });

  test('xena:restartSessions restarts only idle sessions', async () => {
    // given
    const restart = vi.fn(() => Promise.resolve());
    const statuses: TabStatus[] = [
      { tabId: 'a', dot: 'idle', sessionAlive: true, exitCode: null, resumeFailed: false, sync: null },
      { tabId: 'b', dot: 'working', sessionAlive: true, exitCode: null, resumeFailed: false, sync: null },
    ];
    registerXena({ sessions: { restart }, status: { statuses: () => statuses } } as unknown as IpcDeps);
    const restartSessions = handle.mock.calls.find(([channel]) => channel === 'xena:restartSessions')?.[1];
    // when
    const got = await restartSessions?.({});
    // then
    expect(got).toEqual({ restarted: 1, busy: 1, failed: 0 });
    expect(restart).toHaveBeenCalledExactlyOnceWith('a');
  });
});
