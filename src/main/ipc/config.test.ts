import { EventEmitter } from 'node:events';
import type { BrowserWindow, IpcMainInvokeEvent, MenuItemConstructorOptions } from 'electron';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { SessionManager } from '@main/sessions/SessionManager';
import type { StatusEngine } from '@main/sessions/StatusEngine';
import type { Terminals } from '@main/sessions/Terminals';
import type { Fetched } from '@shared/types/app/fetched';
import type { MapleConfig } from '@shared/types/config/mapleConfig';
import type { ProjectConfig } from '@shared/types/config/projectConfig';
import { registerConfig } from './config';
import type { Dictation } from '@main/dictation/Dictation';
import type { MenuActions } from '@main/app/window/menu';
import type { StartQueue } from '@main/sessions/StartQueue';
import { fakeRunner } from '@main/testing/fakeRunner';
import type { IpcDeps as ListsDeps } from './index';

type Handler = (event: IpcMainInvokeEvent) => Promise<unknown>;

const { handle, loadConfig, setAppMenu, saveConfig } = vi.hoisted(() => ({
  saveConfig: vi.fn(() => Promise.resolve<string | null>(null)),
  handle: vi.fn<(channel: string, handler: Handler) => void>(),
  loadConfig: vi.fn(),
  setAppMenu: vi.fn<(actions: MenuActions) => void>(),
}));

vi.mock('electron', () => ({ ipcMain: { handle } }));
vi.mock('@main/app/config/config', () => ({ loadConfig }));
vi.mock('@main/app/window/menu', () => ({ setAppMenu }));
vi.mock('@main/app/config/saveConfig', () => ({ saveConfig, readRawConfig: vi.fn() }));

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
    const menuReload = setAppMenu.mock.calls[0]?.[0].reloadConfig ?? (() => Promise.resolve());
    // when
    await menuReload();
    // then
    expect(await handler('config:get')(event)).toEqual(second);
    expect(sendToWindow).toHaveBeenCalledWith('config:changed', second);
  });
});

describe('registerConfig menu', () => {
  test('passes the zoom setter to the menu', async () => {
    // given
    vi.clearAllMocks();
    loadConfig.mockResolvedValue(first);
    const d = deps();
    registerConfig(d);
    // when
    await setAppMenu.mock.calls[0]?.[0].setZoom('in');
    // then
    expect(d.setZoom).toHaveBeenCalledWith('in');
  });

  test('the menu report trigger tells the window', () => {
    // given
    vi.clearAllMocks();
    loadConfig.mockResolvedValue(first);
    const { win, sendToWindow } = fakeWindow(false);
    registerConfig(deps(() => win));
    // when
    setAppMenu.mock.calls[0]?.[0].reportBug();
    // then
    expect(sendToWindow).toHaveBeenCalledWith('app:reportRequested');
  });

  test('the menu shortcuts trigger tells the window', () => {
    // given
    vi.clearAllMocks();
    loadConfig.mockResolvedValue(first);
    const { win, sendToWindow } = fakeWindow(false);
    registerConfig(deps(() => win));
    // when
    setAppMenu.mock.calls[0]?.[0].showShortcuts();
    // then
    expect(sendToWindow).toHaveBeenCalledWith('app:shortcutsRequested');
  });

  test('the menu settings trigger tells the window', () => {
    // given
    vi.clearAllMocks();
    loadConfig.mockResolvedValue(first);
    const { win, sendToWindow } = fakeWindow(false);
    registerConfig(deps(() => win));
    // when
    setAppMenu.mock.calls[0]?.[0].openSettings();
    // then
    expect(sendToWindow).toHaveBeenCalledWith('config:settingsRequested');
  });

  test('the menu projects trigger tells the window', () => {
    // given
    vi.clearAllMocks();
    loadConfig.mockResolvedValue(first);
    const { win, sendToWindow } = fakeWindow(false);
    registerConfig(deps(() => win));
    // when
    setAppMenu.mock.calls[0]?.[0].openProjects();
    // then
    expect(sendToWindow).toHaveBeenCalledWith('config:projectsRequested');
  });

  test('the menu carries the dictation items and its toggle tells the window', () => {
    // given
    const { win, sendToWindow } = fakeWindow(false);
    registerConfig(deps(() => win));
    const items = setAppMenu.mock.calls[0]?.[0].dictation ?? [];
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
  type SaveHandler = (event: IpcMainInvokeEvent, raw: Record<string, unknown>) => Promise<unknown>;

  test.each([
    { name: 'applies the saved notifications choice', raw: { notifications: false }, calls: [[false]] },
    { name: 'leaves notifications alone when the config does not set them', raw: {}, calls: [] },
  ])('$name', async ({ raw, calls }) => {
    // given
    vi.clearAllMocks();
    loadConfig.mockResolvedValue(first);
    const d = deps();
    registerConfig(d);
    const save = handler('config:save') as unknown as SaveHandler;
    // when
    await save(event, raw);
    // then
    expect(vi.mocked(d.setNotifications).mock.calls).toEqual(calls);
  });
});
