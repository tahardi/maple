import { EventEmitter } from 'node:events';
import type { BrowserWindow, IpcMainInvokeEvent, MenuItemConstructorOptions } from 'electron';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { SessionManager } from '@main/sessions/SessionManager';
import type { StatusEngine } from '@main/sessions/StatusEngine';
import type { Terminals } from '@main/sessions/Terminals';
import type { Fetched } from '@shared/types/app/fetched';
import type { MapleConfig } from '@shared/types/config/mapleConfig';
import type { ProjectConfig } from '@shared/types/config/projectConfig';
import type { AnchorholdSaved } from '@shared/types/config/anchorholdSaved';
import type { ExecInput } from '@main/util/execInput';
import type { RawConfig } from '@shared/types/config/rawConfig';
import { authorizeChange } from '@main/app/config/authorizeChange';
import { appLogger } from '@main/app/log/log';
import { registerConfig } from './config';
import type { Dictation } from '@main/dictation/Dictation';
import type { MenuActions } from '@main/app/window/menu';
import type { StartQueue } from '@main/sessions/StartQueue';
import { fakeRunner } from '@main/testing/fakeRunner';
import type { IpcDeps as ListsDeps } from './index';

type Handler = (event: IpcMainInvokeEvent, ...args: unknown[]) => Promise<unknown>;

const {
  handle,
  loadConfig,
  saveConfig,
  shownConfig,
  setAppMenu,
  pathChoices,
  pickPath,
  reloadVaults,
  saveAnchorholdSettings,
  runAnchorhold,
} = vi.hoisted(() => ({
  reloadVaults: vi.fn<() => Promise<unknown>>(),
  saveAnchorholdSettings: vi.fn<(next: unknown, authorize: unknown) => Promise<AnchorholdSaved>>(),
  runAnchorhold: vi.fn<ExecInput>(),
  pathChoices: vi.fn<(text: string) => Promise<string[]>>(),
  pickPath: vi.fn<(window: BrowserWindow | null, kind: string, start: string) => Promise<string | null>>(),
  handle: vi.fn<(channel: string, handler: Handler) => void>(),
  loadConfig: vi.fn(),
  saveConfig: vi.fn<(raw: unknown, authorize: unknown) => Promise<string | null>>(),
  shownConfig: vi.fn<(choice: boolean | null) => Promise<RawConfig>>(),
  setAppMenu: vi.fn<(actions: MenuActions) => void>(),
}));

vi.mock('electron', () => ({ ipcMain: { handle } }));
vi.mock('@main/app/config/config', () => ({ loadConfig }));
vi.mock('@main/app/config/pathChoices', () => ({ pathChoices }));
vi.mock('@main/app/config/pickPath', () => ({ pickPath }));
vi.mock('@main/app/config/saveConfig', () => ({ saveConfig }));
vi.mock('@main/app/config/shownConfig', () => ({ shownConfig }));
vi.mock('@main/vault/anchorhold/vaultCatalog', () => ({ reloadVaults }));
vi.mock('@main/vault/anchorhold/settings/anchorholdSettings', () => ({
  readAnchorholdSettings: vi.fn(),
  saveAnchorholdSettings,
}));
vi.mock('@main/util/execInput', () => ({ execInput: () => runAnchorhold }));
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
    vibeMoves: () => null,
    restartIntoVibe: null,
    vibeBehind: () => null,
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
    vaultsChanged: vi.fn(),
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
    const [[{ reloadConfig }]] = setAppMenu.mock.calls;
    // when
    await reloadConfig();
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
    const [[{ setZoom }]] = setAppMenu.mock.calls;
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
    const [[{ reportBug }]] = setAppMenu.mock.calls;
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
    const [[{ showShortcuts }]] = setAppMenu.mock.calls;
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
    const [[{ openSettings }]] = setAppMenu.mock.calls;
    // when
    openSettings();
    // then
    expect(sendToWindow).toHaveBeenCalledWith('config:settingsRequested');
  });

  test('the menu projects trigger tells the window', () => {
    // given
    vi.clearAllMocks();
    loadConfig.mockResolvedValue(first);
    const { win, sendToWindow } = fakeWindow(false);
    registerConfig(deps(() => win));
    const [[{ openProjects }]] = setAppMenu.mock.calls;
    // when
    openProjects();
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

  test('config:save asks for the password and then a touch', async () => {
    // given
    saveConfig.mockResolvedValue(null);
    registerConfig(deps());
    // when
    await handler('config:save')(event, { transcribers: [] });
    // then
    expect(saveConfig).toHaveBeenCalledExactlyOnceWith({ transcribers: [] }, authorizeChange);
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

describe('registerConfig anchorhold', () => {
  const next = { search: { default_limit: 3 } };

  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    loadConfig.mockReset().mockResolvedValue(first);
    reloadVaults.mockReset().mockResolvedValue({ vaults: [], saveVault: null });
    runAnchorhold.mockReset().mockResolvedValue({ code: 0, stdout: '', stderr: '' });
  });

  test.each([
    { name: 'after a good save', reload: () => Promise.resolve({ vaults: [], saveVault: null }), warned: [] },
    {
      name: 'even when the vault list cannot be read',
      reload: () => Promise.reject(new Error('reading vaults: x')),
      warned: [['vault', 'failed', { operation: 'reloadVaults', error: 'reading vaults: x' }]],
    },
  ])('saveAnchorhold refreshes the vaults $name', async ({ reload, warned }) => {
    // given
    const warn = vi.spyOn(appLogger, 'warn');
    reloadVaults.mockImplementation(reload);
    saveAnchorholdSettings.mockResolvedValue({ error: null, reindex: false });
    const given = deps();
    registerConfig(given);
    // when
    const saved = await handler('config:saveAnchorhold')(event, next);
    // then
    expect(saved).toEqual({ error: null, reindex: false });
    expect(reloadVaults).toHaveBeenCalledOnce();
    expect(given.vaultsChanged).toHaveBeenCalledOnce();
    expect(warn.mock.calls).toEqual(warned);
    expect(runAnchorhold).not.toHaveBeenCalled();
  });

  test.each([
    { name: 'works', result: { code: 0, stdout: '', stderr: '' }, warned: [] },
    {
      name: 'fails',
      result: { code: 1, stdout: '', stderr: 'warning\nboom\n' },
      warned: [['vault', 'failed', { operation: 'reindex', error: 'boom' }]],
    },
    {
      name: 'finds no anchorhold',
      result: { code: 127, stdout: '', stderr: '' },
      warned: [
        ['vault', 'failed', { operation: 'reindex', error: "anchorhold is not installed or not on Maple's PATH" }],
      ],
    },
  ])('saveAnchorhold re-indexes in the background and refreshes again when it $name', async ({ result, warned }) => {
    // given
    const warn = vi.spyOn(appLogger, 'warn');
    let finish: () => void = () => undefined;
    runAnchorhold.mockReturnValue(
      new Promise((resolve) => {
        finish = () => {
          resolve(result);
        };
      }),
    );
    saveAnchorholdSettings.mockResolvedValue({ error: null, reindex: true });
    const given = deps();
    registerConfig(given);
    // when
    const saved = await handler('config:saveAnchorhold')(event, next);
    const before = given.vaultsChanged.mock.calls.length;
    finish();
    // then
    expect(saved).toEqual({ error: null, reindex: true });
    expect(before).toBe(1);
    expect(runAnchorhold).toHaveBeenCalledExactlyOnceWith(['index', '--quiet'], null, 1_800_000);
    await vi.waitFor(() => {
      expect(given.vaultsChanged).toHaveBeenCalledTimes(2);
    });
    expect(warn.mock.calls).toEqual(warned);
  });

  test('config:saveAnchorhold asks for the password and then a touch', async () => {
    // given
    saveAnchorholdSettings.mockClear().mockResolvedValue({ error: null, reindex: false });
    registerConfig(deps());
    // when
    await handler('config:saveAnchorhold')(event, { vaults: [] });
    // then
    expect(saveAnchorholdSettings).toHaveBeenCalledExactlyOnceWith({ vaults: [] }, authorizeChange);
  });

  test('a refused saveAnchorhold refreshes nothing', async () => {
    // given
    const refused = { error: 'authorizing settings change: not authorized', reindex: false };
    saveAnchorholdSettings.mockResolvedValue(refused);
    const given = deps();
    registerConfig(given);
    // when
    const saved = await handler('config:saveAnchorhold')(event, next);
    // then
    expect(saved).toEqual(refused);
    expect(reloadVaults).not.toHaveBeenCalled();
    expect(given.vaultsChanged).not.toHaveBeenCalled();
  });
});
