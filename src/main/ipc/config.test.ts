import { EventEmitter } from 'node:events';
import type { BrowserWindow, IpcMainInvokeEvent, MenuItemConstructorOptions } from 'electron';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { SessionManager } from '@main/sessions/SessionManager';
import type { StatusEngine } from '@main/sessions/StatusEngine';
import type { Terminals } from '@main/sessions/Terminals';
import type { Fetched } from '@shared/types/app/fetched';
import type { MapleConfig } from '@shared/types/config/mapleConfig';
import type { ProjectConfig } from '@shared/types/config/projectConfig';
import type { RawConfig } from '@shared/types/config/rawConfig';
import { registerConfig } from './config';
import type { Dictation } from '@main/dictation/Dictation';
import type { ZoomChange } from '@main/app/window/zoom/zoom';
import type { StartQueue } from '@main/sessions/StartQueue';
import { fakeRunner } from '@main/testing/fakeRunner';
import type { IpcDeps as ListsDeps } from './index';

type Handler = (event: IpcMainInvokeEvent, ...args: unknown[]) => Promise<unknown>;

const { handle, loadConfig, saveConfig, shownConfig, setAppMenu, pathChoices, pickPath } = vi.hoisted(() => ({
  pathChoices: vi.fn<(text: string) => Promise<string[]>>(),
  pickPath: vi.fn<(window: BrowserWindow | null, kind: string, start: string) => Promise<string | null>>(),
  handle: vi.fn<(channel: string, handler: Handler) => void>(),
  loadConfig: vi.fn(),
  saveConfig: vi.fn<() => Promise<string | null>>(),
  shownConfig: vi.fn<(choice: boolean | null) => Promise<RawConfig>>(),
  setAppMenu:
    vi.fn<
      (
        reload: () => Promise<unknown>,
        setNotifications: (on: boolean) => Promise<void>,
        setZoom: (change: ZoomChange) => Promise<void>,
        reportBug: () => void,
        showShortcuts: () => void,
        mergeMain: (() => void) | null,
        dictation: MenuItemConstructorOptions[],
        openSettings: () => void,
      ) => void
    >(),
}));

vi.mock('electron', () => ({ ipcMain: { handle } }));
vi.mock('@main/app/config/config', () => ({ loadConfig }));
vi.mock('@main/app/config/pathChoices', () => ({ pathChoices }));
vi.mock('@main/app/config/pickPath', () => ({ pickPath }));
vi.mock('@main/app/config/saveConfig', () => ({ saveConfig }));
vi.mock('@main/app/config/shownConfig', () => ({ shownConfig }));
vi.mock('@main/app/window/menu', () => ({ setAppMenu }));

const event = {} as IpcMainInvokeEvent;
const sessions = {} as SessionManager;
const first = { data: null, error: 'reading config: missing', fetchedAt: null };
const second = { data: null, error: null, fetchedAt: '2026-10-17T00:00:00.000Z' };
const halo: ProjectConfig = {
  name: 'Halo',
  jiraKey: 'HALO',
  jiraBoardId: 7,
  plannerDir: '/tmp/halo',
  repo: 'tahardi/halo',
  otherRepos: [],
};
const loaded = (projects: ProjectConfig[], notifications = true): Fetched<MapleConfig> => ({
  data: {
    worktreesDir: '/tmp/wts',
    notifications,
    backgroundWaitMinutes: 15,
    limitRetryMinutes: 15,
    limitGiveUpHours: 3,
    eventKeepDays: 365,
    eventMaxMegabytes: 200,
    stateBackups: 3,
    startAtOnce: 4,
    startGapSeconds: 90,
    maxWorking: 8,
    maxLoadPerCore: 0.8,
    minFreeMegabytes: 2048,
    projects,
    actions: [],
    remote: null,
    transcribers: [],
  },
  error: null,
  fetchedAt: '2026-10-18T00:00:00.000Z',
});

function handler(channel: string): Handler {
  const call = handle.mock.calls.find(([name]) => name === channel);
  if (!call) {
    throw new Error(`finding handler for ${channel}`);
  }
  return call[1];
}

const DICTATION_SETTINGS = { transcribers: ['Whisper'], transcriber: 'Whisper', autoSend: true };
const DICTATION_ITEMS: MenuItemConstructorOptions[] = [{ label: 'Whisper', type: 'radio' }];

function fakeDictation() {
  const listeners: (() => void)[] = [];
  return {
    menu: vi.fn((toggle: () => void) => [{ label: 'Toggle', click: toggle }, ...DICTATION_ITEMS]),
    settings: vi.fn(() => DICTATION_SETTINGS),
    onChanged: vi.fn((cb: () => void) => {
      listeners.push(cb);
    }),
    change: () => {
      listeners.forEach((cb) => {
        cb();
      });
    },
  };
}

function deps(window: () => BrowserWindow | null = () => null, dictation = fakeDictation()) {
  return {
    window,
    worktreeFor: () => null,
    project: () => Promise.resolve(null),
    sessions,
    terminals: {} as Terminals,
    status: {} as StatusEngine,
    setActiveTab: vi.fn(),
    warnings: () => [],
    xenaStatus: () => null,
    notificationsChoice: () => false,
    setNotifications: vi.fn(() => Promise.resolve()),
    setZoom: vi.fn(() => Promise.resolve()),
    configLoaded: vi.fn(() => Promise.resolve()),
    setLastProject: vi.fn(() => Promise.resolve()),
    lastProject: () => Promise.resolve(null),
    setSeen: () => Promise.resolve(),
    seen: () => Promise.resolve({}),
    startQueue: new EventEmitter() as StartQueue,
    lists: {} as ListsDeps['lists'],
    channel: () => Promise.reject(new Error('reading channel: not faked')),
    switchChannel: () => Promise.resolve(),
    betaMoves: () => null,
    restartIntoBeta: null,
    betaBehind: () => null,
    mergeMain: null,
    releaseBehind: () => null,
    updateRelease: null,
    dictation: dictation as unknown as Dictation,
    startReview: () => Promise.reject(new Error('opening review: not faked')),
    prs: {
      latest: () => Promise.resolve({ data: null, error: null, fetchedAt: null }),
      search: () => Promise.resolve(null),
      refresh: () => undefined,
    },
    jira: new Promise<never>(() => undefined),
    jiraCreds: new Promise<never>(() => undefined),
    watchVault: () => undefined,
    openNoteWindow: () => undefined,
    reviewsDir: '/tmp/maple/reviews',
    runner: fakeRunner(),
    home: '/home/dev',
  };
}

function fakeWindow(destroyed: boolean) {
  const sendToWindow = vi.fn();
  const win = { isDestroyed: () => destroyed, webContents: { send: sendToWindow } } as unknown as BrowserWindow;
  return { win, sendToWindow };
}

describe('registerConfig', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadConfig.mockReset().mockResolvedValueOnce(first).mockResolvedValueOnce(second);
  });

  test('get serves the startup load without loading again', async () => {
    // given
    registerConfig(deps());
    // when
    const results = [await handler('config:get')(event), await handler('config:get')(event)];
    // then
    expect(results).toEqual([first, first]);
    expect(loadConfig).toHaveBeenCalledTimes(1);
  });

  test('reload refreshes the cached config and notifies the window', async () => {
    // given
    const { win, sendToWindow } = fakeWindow(false);
    registerConfig(deps(() => win));
    // when
    const reloaded = await handler('config:reload')(event);
    const after = await handler('config:get')(event);
    // then
    expect(reloaded).toEqual(second);
    expect(after).toEqual(second);
    expect(sendToWindow).toHaveBeenCalledWith('config:changed', second);
  });

  test('reload hands the new config to the app before notifying the window', async () => {
    // given
    const reloadedConfig = loaded([halo]);
    loadConfig.mockReset().mockResolvedValueOnce(first).mockResolvedValueOnce(reloadedConfig);
    const { win, sendToWindow } = fakeWindow(false);
    const given = deps(() => win);
    registerConfig(given);
    // when
    await handler('config:reload')(event);
    // then
    expect(given.configLoaded).toHaveBeenCalledWith(reloadedConfig.data);
    const [handedOver] = given.configLoaded.mock.invocationCallOrder;
    const [notified] = sendToWindow.mock.invocationCallOrder;
    expect(handedOver).toBeLessThan(notified);
  });

  test.each([
    { name: 'no window', destroyed: null },
    { name: 'a destroyed window', destroyed: true },
  ])('reload skips notifying $name', async ({ destroyed }) => {
    // given
    const { win, sendToWindow } = fakeWindow(destroyed ?? false);
    registerConfig(deps(() => (destroyed === null ? null : win)));
    // when
    const reloaded = await handler('config:reload')(event);
    // then
    expect(reloaded).toEqual(second);
    expect(sendToWindow).not.toHaveBeenCalled();
  });

  test('menu reload refreshes the cache and notifies the window', async () => {
    // given
    const { win, sendToWindow } = fakeWindow(false);
    registerConfig(deps(() => win));
    const [[menuReload]] = setAppMenu.mock.calls;
    // when
    await menuReload();
    // then
    expect(await handler('config:get')(event)).toEqual(second);
    expect(sendToWindow).toHaveBeenCalledWith('config:changed', second);
  });
});

describe('registerConfig menu', () => {
  test('passes the notifications setter to the menu', async () => {
    // given
    vi.clearAllMocks();
    loadConfig.mockResolvedValue(first);
    const d = deps();
    registerConfig(d);
    const [[, setNotifications]] = setAppMenu.mock.calls;
    // when
    await setNotifications(false);
    // then
    expect(d.setNotifications).toHaveBeenCalledWith(false);
  });

  test('passes the zoom setter to the menu', async () => {
    // given
    vi.clearAllMocks();
    loadConfig.mockResolvedValue(first);
    const d = deps();
    registerConfig(d);
    const [[, , setZoom]] = setAppMenu.mock.calls;
    // when
    await setZoom('in');
    // then
    expect(d.setZoom).toHaveBeenCalledWith('in');
  });

  test('the menu report trigger tells the window', () => {
    // given
    vi.clearAllMocks();
    loadConfig.mockResolvedValue(first);
    const { win, sendToWindow } = fakeWindow(false);
    registerConfig(deps(() => win));
    const [[, , , reportBug]] = setAppMenu.mock.calls;
    // when
    reportBug();
    // then
    expect(sendToWindow).toHaveBeenCalledWith('app:reportRequested');
  });

  test('the menu shortcuts trigger tells the window', () => {
    // given
    vi.clearAllMocks();
    loadConfig.mockResolvedValue(first);
    const { win, sendToWindow } = fakeWindow(false);
    registerConfig(deps(() => win));
    const [[, , , , showShortcuts]] = setAppMenu.mock.calls;
    // when
    showShortcuts();
    // then
    expect(sendToWindow).toHaveBeenCalledWith('app:shortcutsRequested');
  });

  test('the menu settings trigger tells the window', () => {
    // given
    vi.clearAllMocks();
    loadConfig.mockResolvedValue(first);
    const { win, sendToWindow } = fakeWindow(false);
    registerConfig(deps(() => win));
    const [[, , , , , , , openSettings]] = setAppMenu.mock.calls;
    // when
    openSettings();
    // then
    expect(sendToWindow).toHaveBeenCalledWith('config:settingsRequested');
  });

  test('the menu merge main trigger tells the window', () => {
    // given
    vi.clearAllMocks();
    loadConfig.mockResolvedValue(first);
    const { win, sendToWindow } = fakeWindow(false);
    registerConfig({ ...deps(() => win), mergeMain: () => Promise.resolve() });
    const [[, , , , , mergeMain]] = setAppMenu.mock.calls;
    // when
    mergeMain?.();
    // then
    expect(sendToWindow).toHaveBeenCalledWith('app:mergeMainRequested');
  });

  test('leaves the merge main trigger out of the menu when this Maple is not a beta build', () => {
    // given
    vi.clearAllMocks();
    loadConfig.mockResolvedValue(first);
    // when
    registerConfig(deps());
    // then
    const [[, , , , , mergeMain]] = setAppMenu.mock.calls;
    expect(mergeMain).toBeNull();
  });

  test('the menu carries the dictation items and its toggle tells the window', () => {
    // given
    const { win, sendToWindow } = fakeWindow(false);
    registerConfig(deps(() => win));
    const items = setAppMenu.mock.calls[0]?.[6] ?? [];
    // when
    items[0]?.click?.({} as never, undefined, {});
    // then
    expect(items.slice(1)).toEqual(DICTATION_ITEMS);
    expect(sendToWindow).toHaveBeenCalledWith('dictation:toggle');
  });

  test('a dictation change rebuilds the menu', () => {
    // given
    const dictation = fakeDictation();
    registerConfig(deps(() => null, dictation));
    // when
    dictation.change();
    // then
    expect(setAppMenu).toHaveBeenCalledTimes(2);
  });

  test('reload rebuilds the menu and sends the dictation settings', async () => {
    // given
    const { win, sendToWindow } = fakeWindow(false);
    registerConfig(deps(() => win));
    // when
    await handler('config:reload')(event);
    // then
    expect(setAppMenu).toHaveBeenCalledTimes(2);
    expect(sendToWindow).toHaveBeenCalledWith('dictation:settings', DICTATION_SETTINGS);
  });
});

describe('registerConfig save', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadConfig.mockReset().mockResolvedValueOnce(first).mockResolvedValue(second);
  });

  test.each([
    { name: 'applies the saved notifications choice', raw: { notifications: false }, calls: [[false]] },
    { name: 'leaves notifications alone when the config does not set them', raw: { maxWorking: 3 }, calls: [] },
  ])('$name', async ({ raw, calls }) => {
    // given
    saveConfig.mockResolvedValue(null);
    const { win, sendToWindow } = fakeWindow(false);
    const given = deps(() => win);
    registerConfig(given);
    // when
    const error = await handler('config:save')(event, raw);
    // then
    expect(error).toBeNull();
    expect(given.setNotifications.mock.calls).toEqual(calls);
    expect(sendToWindow).toHaveBeenCalledWith('config:changed', second);
  });

  test('a refused save changes nothing', async () => {
    // given
    saveConfig.mockResolvedValue('saving config: maxWorking: too small');
    const { win, sendToWindow } = fakeWindow(false);
    const given = deps(() => win);
    registerConfig(given);
    // when
    const error = await handler('config:save')(event, { notifications: false });
    // then
    expect(error).toBe('saving config: maxWorking: too small');
    expect(given.setNotifications).not.toHaveBeenCalled();
    expect(sendToWindow).not.toHaveBeenCalled();
  });
});

describe('registerConfig raw', () => {
  test('returns the config to show with the stored notifications choice', async () => {
    // given
    vi.clearAllMocks();
    loadConfig.mockReset().mockResolvedValue(first);
    const shown = { raw: { notifications: false }, error: null };
    shownConfig.mockResolvedValue(shown);
    registerConfig(deps());
    // when
    const result = await handler('config:raw')(event);
    // then
    expect(result).toEqual(shown);
    expect(shownConfig).toHaveBeenCalledExactlyOnceWith(false);
  });
});

describe('registerConfig paths', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadConfig.mockReset().mockResolvedValue(first);
  });

  test.each([
    { name: 'pickPath rejects a kind other than file or folder', channel: 'pickPath', args: ['socket', '~/'] },
    { name: 'pickPath rejects a path over 4096 characters', channel: 'pickPath', args: ['file', 'a'.repeat(4097)] },
    { name: 'pathChoices rejects a path over 4096 characters', channel: 'pathChoices', args: ['a'.repeat(4097)] },
  ])('config:$name', async ({ channel, args }) => {
    // given
    registerConfig(deps());
    // when
    const asking = async () => handler(`config:${channel}`)(event, ...args);
    // then
    await expect(asking).rejects.toThrow(`handling config:${channel}: arguments are invalid`);
  });

  test('config:pathChoices lists choices for the typed path', async () => {
    // given
    pathChoices.mockResolvedValue(['~/models/']);
    registerConfig(deps());
    // when
    const choices = await handler('config:pathChoices')(event, '~/m');
    // then
    expect(choices).toEqual(['~/models/']);
    expect(pathChoices).toHaveBeenCalledExactlyOnceWith('~/m');
  });

  test('config:pickPath opens the picker over the window', async () => {
    // given
    pickPath.mockResolvedValue('~/wts');
    const { win } = fakeWindow(false);
    registerConfig(deps(() => win));
    // when
    const picked = await handler('config:pickPath')(event, 'folder', '~/');
    // then
    expect(picked).toBe('~/wts');
    expect(pickPath).toHaveBeenCalledExactlyOnceWith(win, 'folder', '~/');
  });
});
