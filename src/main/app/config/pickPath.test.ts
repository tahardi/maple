import { homedir } from 'node:os';
import { join } from 'node:path';
import type { BrowserWindow, OpenDialogOptions, OpenDialogReturnValue } from 'electron';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { pickPath } from './pickPath';

const { showOpenDialog } = vi.hoisted(() => ({
  showOpenDialog:
    vi.fn<(...args: [BrowserWindow, OpenDialogOptions] | [OpenDialogOptions]) => Promise<OpenDialogReturnValue>>(),
}));

vi.mock('electron', () => ({ dialog: { showOpenDialog } }));

const window = {} as BrowserWindow;

describe('pickPath', () => {
  beforeEach(() => {
    showOpenDialog.mockReset();
  });

  test.each([
    { kind: 'file' as const, start: ' ~/models/a.bin ', opens: 'openFile', at: join(homedir(), 'models/a.bin') },
    { kind: 'folder' as const, start: '/srv/wts', opens: 'openDirectory', at: '/srv/wts' },
    { kind: 'file' as const, start: 'ffmpeg', opens: 'openFile', at: undefined },
    { kind: 'file' as const, start: '', opens: 'openFile', at: undefined },
  ])('opens a $kind picker from "$start"', async ({ kind, start, opens, at }) => {
    // given
    showOpenDialog.mockResolvedValue({ canceled: false, filePaths: [join(homedir(), 'picked')] });
    // when
    const picked = await pickPath(window, kind, start);
    // then
    expect(picked).toBe('~/picked');
    expect(showOpenDialog).toHaveBeenCalledExactlyOnceWith(window, {
      defaultPath: at,
      properties: [opens, 'showHiddenFiles'],
    });
  });

  test('opens the picker on its own when there is no window', async () => {
    // given
    showOpenDialog.mockResolvedValue({ canceled: false, filePaths: ['/m/tiny.bin'] });
    // when
    const picked = await pickPath(null, 'file', '');
    // then
    expect(picked).toBe('/m/tiny.bin');
    expect(showOpenDialog).toHaveBeenCalledExactlyOnceWith({
      defaultPath: undefined,
      properties: ['openFile', 'showHiddenFiles'],
    });
  });

  test('returns nothing when the picker is cancelled', async () => {
    // given
    showOpenDialog.mockResolvedValue({ canceled: true, filePaths: [] });
    // when
    const picked = await pickPath(window, 'file', '');
    // then
    expect(picked).toBeNull();
  });
});
