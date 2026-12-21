import { describe, expect, test, vi } from 'vitest';
import { authorizeChange } from '@main/app/config/authorizeChange';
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
    registerXena();
    const save = handle.mock.calls.find(([channel]) => channel === 'xena:saveSettings')?.[1];
    // when
    await save?.({}, 'inventory', { settings: {} });
    // then
    expect(saveXenaSettings).toHaveBeenCalledExactlyOnceWith('inventory', { settings: {} }, authorizeChange);
  });
});
