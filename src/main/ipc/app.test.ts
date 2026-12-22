import { EventEmitter } from 'node:events';
import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Dot } from '@shared/types/tabs/dot';
import type { KeptTab } from '@shared/types/tabs/keptTab';
import type { TabState } from '@shared/types/tabs/tabState';
import type { TabStatus } from '@shared/types/tabs/tabStatus';
import type { XenaStatus } from '@shared/types/app/xenaStatus';
import type { SessionManager } from '@main/sessions/SessionManager';
import type { StatusEngine } from '@main/sessions/StatusEngine';
import type { Terminals } from '@main/sessions/Terminals';
import { registerApp } from './app';
import type { StartQueue } from '@main/sessions/StartQueue';
import { fakeRunner } from '@main/testing/fakeRunner';
import type { IpcDeps as ListsDeps } from './index';
import type { Channel } from '@shared/types/app/channel';
import type { ChannelInfo } from '@shared/types/app/channelInfo';
import type { VibeMoves } from '@shared/types/app/vibeMoves';
import type { IpcDeps } from './index';

const CHANNEL: ChannelInfo = {
  channel: 'release',
  version: '0.1.0',
  sha: 'abc1234',
  built: '2026-12-19T10:00:00.000Z',
  switchable: true,
  host: true,
  reason: null,
};

type Handler = (event: IpcMainInvokeEvent, ...args: unknown[]) => Promise<unknown>;
type QuitEvent = { preventDefault: () => void };

const { handle, on, appOn, quit } = vi.hoisted(() => ({
  handle: vi.fn<(channel: string, handler: Handler) => void>(),
  on: vi.fn<(channel: string, listener: () => void) => void>(),
  appOn: vi.fn<(event: string, listener: (e: QuitEvent) => void) => void>(),
  quit: vi.fn(),
}));

vi.mock('electron', () => ({ ipcMain: { handle, on }, app: { on: appOn, quit } }));

const tabs: Record<string, TabState> = {
  t1: {
    id: 't1',
    projectKey: 'DIG',
    kind: 'card',
    cardKey: 'DIG-44',
    sessionId: 's1',
    worktreePath: null,
    worktreePaths: [],
  },
  t2: {
    id: 't2',
    projectKey: 'BEAR',
    kind: 'card',
    cardKey: 'BEAR-12',
    sessionId: 's2',
    worktreePath: null,
    worktreePaths: [],
  },
  t3: {
    id: 't3',
    projectKey: 'DIG',
    kind: 'card',
    cardKey: 'DIG-45',
    sessionId: 's3',
    worktreePath: null,
    worktreePaths: [],
  },
  t4: {
    id: 't4',
    projectKey: 'DIG',
    kind: 'planner',
    cardKey: null,
    sessionId: 's4',
    worktreePath: null,
    worktreePaths: [],
  },
};

function setup(
  dots: Record<string, TabStatus['dot']> = {},
  warnings: string[] = [],
  lastProject: string | null = 'MPL',
  seen: Record<string, Dot> = {},
  kept: KeptTab[] = [],
  xenaStatus: XenaStatus | null = null,
  switchChannel: (to: Channel) => Promise<void> = () => Promise.resolve(),
  vibe: Partial<
    Pick<IpcDeps, 'vibeMoves' | 'restartIntoVibe' | 'vibeBehind' | 'mergeMain' | 'releaseBehind' | 'updateRelease'>
  > = {},
) {
  const sendToWindow = vi.fn();
  const discardKept = vi.fn();
  const setNotifications = vi.fn(() => Promise.resolve());
  const setLastProject = vi.fn(() => Promise.resolve());
  const setSeen = vi.fn(() => Promise.resolve());
  const switchSpy = vi.fn(switchChannel);
  const statuses = Object.entries(dots).map(([tabId, dot]) => ({
    tabId,
    dot,
    sessionAlive: true,
    exitCode: null,
    resumeFailed: false,
    sync: null,
  }));
  registerApp({
    window: () => ({ isDestroyed: () => false, webContents: { send: sendToWindow } }) as unknown as BrowserWindow,
    worktreeFor: () => null,
    project: () => Promise.resolve(null),
    sessions: {
      get: (id: string) => tabs[id] ?? null,
      keptTabs: () => kept,
      discardKept,
    } as unknown as SessionManager,
    terminals: {} as Terminals,
    status: { statuses: () => statuses } as unknown as StatusEngine,
    setActiveTab: () => undefined,
    notificationsChoice: () => null,
    setNotifications,
    setZoom: () => Promise.resolve(),
    warnings: () => warnings,
    xenaStatus: () => xenaStatus,
    configLoaded: () => Promise.resolve(),
    setLastProject,
    lastProject: () => Promise.resolve(lastProject),
    setSeen,
    seen: () => Promise.resolve(seen),
    startQueue: new EventEmitter() as StartQueue,
    lists: {} as ListsDeps['lists'],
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
    vaultsChanged: () => undefined,
    reviewsDir: '/tmp/maple/reviews',
    runner: fakeRunner(),
    home: '/home/dev',
    channel: () => Promise.resolve(CHANNEL),
    switchChannel: switchSpy,
    vibeMoves: () => null,
    restartIntoVibe: null,
    vibeBehind: () => null,
    mergeMain: null,
    releaseBehind: () => null,
    updateRelease: null,
    dictation: {} as never,
    ...vibe,
  });
  const beforeQuit = appOn.mock.calls.find(([name]) => name === 'before-quit')?.[1];
  const confirmQuit = on.mock.calls.find(([name]) => name === 'app:confirmQuit')?.[1];
  if (!beforeQuit || !confirmQuit) {
    throw new Error('finding quit listeners');
  }
  const requestQuit = () => {
    const event = { preventDefault: vi.fn() };
    beforeQuit(event);
    return event;
  };
  return {
    sendToWindow,
    setNotifications,
    setLastProject,
    setSeen,
    requestQuit,
    confirmQuit,
    discardKept,
    switchSpy,
  };
}

describe('registerApp', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test.each([true, false])('app:setNotifications passes %s to the setter', async (on) => {
    // given
    const { setNotifications } = setup();
    const call = handle.mock.calls.find(([channel]) => channel === 'app:setNotifications');
    // when
    await call?.[1]({} as IpcMainInvokeEvent, on);
    // then
    expect(setNotifications).toHaveBeenCalledWith(on);
  });

  test('app:kept returns the kept tabs', async () => {
    // given
    const kept: KeptTab[] = [{ tab: tabs.t4, reason: 'project DIG is not in config' }];
    setup({}, [], 'MPL', {}, kept);
    const call = handle.mock.calls.find(([channel]) => channel === 'app:kept');
    // when
    const got = await call?.[1]({} as IpcMainInvokeEvent);
    // then
    expect(got).toEqual(kept);
  });

  test('app:discardKept passes the tab id to the session manager', async () => {
    // given
    const { discardKept } = setup();
    const call = handle.mock.calls.find(([channel]) => channel === 'app:discardKept');
    // when
    await call?.[1]({} as IpcMainInvokeEvent, 'old-1');
    // then
    expect(discardKept).toHaveBeenCalledWith('old-1');
  });

  test('app:setLastProject passes the key to the setter', async () => {
    // given
    const { setLastProject } = setup();
    const call = handle.mock.calls.find(([channel]) => channel === 'app:setLastProject');
    // when
    await call?.[1]({} as IpcMainInvokeEvent, 'MPL');
    // then
    expect(setLastProject).toHaveBeenCalledWith('MPL');
  });

  test.each([
    { name: 'a number', args: [42] },
    { name: 'no key', args: [] },
    { name: 'an empty key', args: [''] },
    { name: 'a malformed key', args: ['mpl x'] },
  ])('app:setLastProject rejects $name', async ({ args }) => {
    // given
    const { setLastProject } = setup();
    const call = handle.mock.calls.find(([channel]) => channel === 'app:setLastProject');
    // when
    const got = Promise.resolve().then(() => call?.[1]({} as IpcMainInvokeEvent, ...args));
    // then
    await expect(got).rejects.toThrow('handling app:setLastProject: arguments are invalid');
    expect(setLastProject).not.toHaveBeenCalled();
  });

  test.each([
    { name: 'the saved project', saved: 'MPL' },
    { name: 'null when nothing is saved', saved: null },
  ])('app:lastProject returns $name', async ({ saved }) => {
    // given
    setup({}, [], saved);
    const call = handle.mock.calls.find(([channel]) => channel === 'app:lastProject');
    // when
    const got = await call?.[1]({} as IpcMainInvokeEvent);
    // then
    expect(got).toBe(saved);
  });

  test.each([
    { name: 'a map of dots', map: { t1: 'ready' } },
    { name: 'an empty map', map: {} },
  ])('app:setSeen passes $name to the setter', async ({ map }) => {
    // given
    const { setSeen } = setup();
    const call = handle.mock.calls.find(([channel]) => channel === 'app:setSeen');
    // when
    await call?.[1]({} as IpcMainInvokeEvent, map);
    // then
    expect(setSeen).toHaveBeenCalledWith(map);
  });

  test.each([
    { name: 'a number', args: [42] },
    { name: 'an unknown dot', args: [{ t1: 'blue' }] },
    { name: 'no map', args: [] },
    { name: 'an empty tab id', args: [{ '': 'ready' }] },
    { name: 'an over-long tab id', args: [{ ['x'.repeat(101)]: 'ready' }] },
  ])('app:setSeen rejects $name', async ({ args }) => {
    // given
    const { setSeen } = setup();
    const call = handle.mock.calls.find(([channel]) => channel === 'app:setSeen');
    // when
    const got = Promise.resolve().then(() => call?.[1]({} as IpcMainInvokeEvent, ...args));
    // then
    await expect(got).rejects.toThrow('handling app:setSeen: arguments are invalid');
    expect(setSeen).not.toHaveBeenCalled();
  });

  test('app:seen returns the saved map', async () => {
    // given
    setup({}, [], null, { t1: 'waiting' });
    const call = handle.mock.calls.find(([channel]) => channel === 'app:seen');
    // when
    const got = await call?.[1]({} as IpcMainInvokeEvent);
    // then
    expect(got).toEqual({ t1: 'waiting' });
  });

  test.each([
    { name: 'no warnings', warnings: [] },
    {
      name: 'state and restore warnings',
      warnings: ['reading state: bad', 'dropped DIG-44: project DIG is not in config'],
    },
  ])('app:warnings returns $name', async ({ warnings }) => {
    // given
    setup({}, warnings);
    const call = handle.mock.calls.find(([channel]) => channel === 'app:warnings');
    // when
    const got = await call?.[1]({} as IpcMainInvokeEvent);
    // then
    expect(got).toEqual(warnings);
  });

  test.each<{ name: string; status: XenaStatus | null }>([
    { name: 'null before the first check', status: null },
    {
      name: 'the latest status',
      status: { red: true, reasons: ['VM network is cut'], checkedAt: '2026-11-29T12:00:00.000Z' },
    },
  ])('app:xenaStatus returns the latest status: $name', async ({ status }) => {
    // given
    setup({}, [], 'MPL', {}, [], status);
    const call = handle.mock.calls.find(([channel]) => channel === 'app:xenaStatus');
    // when
    const got = await call?.[1]({} as IpcMainInvokeEvent);
    // then
    expect(got).toEqual(status);
  });

  test('quitting while cards work is prevented and asks the window with their keys', () => {
    // given
    const { sendToWindow, requestQuit } = setup({ t1: 'working', t2: 'working', t3: 'idle' });
    // when
    const event = requestQuit();
    // then
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(sendToWindow).toHaveBeenCalledWith('app:quitRequested', ['DIG-44', 'BEAR-12']);
  });

  test('quitting with no working cards goes ahead', () => {
    // given
    const { sendToWindow, requestQuit } = setup({ t1: 'ready' });
    // when
    const event = requestQuit();
    // then
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(sendToWindow).not.toHaveBeenCalled();
  });

  test('confirming quits without asking again', () => {
    // given
    const { sendToWindow, requestQuit, confirmQuit } = setup({ t1: 'working' });
    // when
    confirmQuit();
    const event = requestQuit();
    // then
    expect(quit).toHaveBeenCalledOnce();
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(sendToWindow).not.toHaveBeenCalled();
  });

  test.each([
    { name: 'a working planner tab', tabId: 't4' },
    { name: 'a working tab that is gone', tabId: 'gone' },
  ])('quitting with only $name goes ahead', ({ tabId }) => {
    // given
    const { sendToWindow, requestQuit } = setup({ [tabId]: 'working' });
    // when
    const event = requestQuit();
    // then
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(sendToWindow).not.toHaveBeenCalled();
  });

  test('cancelling and quitting again asks again', () => {
    // given
    const { sendToWindow, requestQuit } = setup({ t1: 'working' });
    requestQuit();
    // when
    const event = requestQuit();
    // then
    expect(event.preventDefault).toHaveBeenCalledOnce();
    expect(sendToWindow).toHaveBeenCalledTimes(2);
  });
  test('app:channel returns the channel info', async () => {
    // given
    setup();
    const call = handle.mock.calls.find(([channel]) => channel === 'app:channel');
    // when
    const got = await call?.[1]({} as IpcMainInvokeEvent);
    // then
    expect(got).toEqual(CHANNEL);
  });

  test('app:switchChannel switches, then quits without asking about working cards', async () => {
    // given
    const { switchSpy, requestQuit, sendToWindow } = setup({ t1: 'working' });
    const call = handle.mock.calls.find(([channel]) => channel === 'app:switchChannel');
    // when
    await call?.[1]({} as IpcMainInvokeEvent, 'vibe');
    const event = requestQuit();
    // then
    expect(switchSpy).toHaveBeenCalledWith('vibe');
    expect(quit).toHaveBeenCalledOnce();
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(sendToWindow).not.toHaveBeenCalled();
  });

  test('app:switchChannel rejects an unknown channel', async () => {
    // given
    const { switchSpy } = setup();
    const call = handle.mock.calls.find(([channel]) => channel === 'app:switchChannel');
    // when
    const got = Promise.resolve().then(() => call?.[1]({} as IpcMainInvokeEvent, 'nightly'));
    // then
    await expect(got).rejects.toThrow('handling app:switchChannel: arguments are invalid');
    expect(switchSpy).not.toHaveBeenCalled();
  });

  test('a failed switch does not quit', async () => {
    // given
    const failing = () => Promise.reject(new Error('building vibe: boom'));
    const { requestQuit } = setup({ t1: 'working' }, [], 'MPL', {}, [], null, failing);
    const call = handle.mock.calls.find(([channel]) => channel === 'app:switchChannel');
    // when
    const got = call?.[1]({} as IpcMainInvokeEvent, 'vibe');
    // then
    await expect(got).rejects.toThrow('building vibe: boom');
    expect(quit).not.toHaveBeenCalled();
    expect(requestQuit().preventDefault).toHaveBeenCalledOnce();
  });

  test('app:vibeMoves returns the latest counts', async () => {
    // given
    const moves: VibeMoves = { maple: 3, dotclaude: 1 };
    setup({}, [], 'MPL', {}, [], null, undefined, { vibeMoves: () => moves });
    const call = handle.mock.calls.find(([channel]) => channel === 'app:vibeMoves');
    // when
    const got = await call?.[1]({} as IpcMainInvokeEvent);
    // then
    expect(got).toEqual(moves);
  });

  test('app:restartIntoVibe restarts then quits without asking', async () => {
    // given
    const restart = vi.fn(() => Promise.resolve());
    const { requestQuit, sendToWindow } = setup({ t1: 'working' }, [], 'MPL', {}, [], null, undefined, {
      restartIntoVibe: restart,
    });
    const call = handle.mock.calls.find(([channel]) => channel === 'app:restartIntoVibe');
    // when
    await call?.[1]({} as IpcMainInvokeEvent);
    const event = requestQuit();
    // then
    expect(restart).toHaveBeenCalledOnce();
    expect(quit).toHaveBeenCalledOnce();
    expect(event.preventDefault).not.toHaveBeenCalled();
    expect(sendToWindow).not.toHaveBeenCalledWith('app:quitRequested', expect.anything());
  });

  test('app:vibePhase starts idle', async () => {
    // given
    setup();
    const call = handle.mock.calls.find(([channel]) => channel === 'app:vibePhase');
    // when
    const got = await call?.[1]({} as IpcMainInvokeEvent);
    // then
    expect(got).toBe('idle');
  });

  test('app:restartIntoVibe tells the window Maple is restarting', async () => {
    // given
    const restart = () => new Promise<void>(() => undefined);
    const { sendToWindow } = setup({}, [], 'MPL', {}, [], null, undefined, { restartIntoVibe: restart });
    const call = handle.mock.calls.find(([channel]) => channel === 'app:restartIntoVibe');
    const phase = handle.mock.calls.find(([channel]) => channel === 'app:vibePhase');
    // when
    void call?.[1]({} as IpcMainInvokeEvent);
    await Promise.resolve();
    // then
    expect(sendToWindow).toHaveBeenCalledWith('app:vibePhase', 'restarting');
    expect(await phase?.[1]({} as IpcMainInvokeEvent)).toBe('restarting');
  });

  test('app:restartIntoVibe builds once when asked twice', async () => {
    // given
    let finish: () => void = () => undefined;
    const restart = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    setup({}, [], 'MPL', {}, [], null, undefined, { restartIntoVibe: restart });
    const call = handle.mock.calls.find(([channel]) => channel === 'app:restartIntoVibe');
    const first = call?.[1]({} as IpcMainInvokeEvent);
    const second = call?.[1]({} as IpcMainInvokeEvent);
    // when
    finish();
    await Promise.all([first, second]);
    // then
    expect(restart).toHaveBeenCalledOnce();
    expect(quit).toHaveBeenCalledOnce();
  });

  test('app:restartIntoVibe goes back to idle when the restart fails', async () => {
    // given
    const restart = vi.fn(() => Promise.reject(new Error('building vibe: syntax error')));
    const { sendToWindow } = setup({}, [], 'MPL', {}, [], null, undefined, { restartIntoVibe: restart });
    const call = handle.mock.calls.find(([channel]) => channel === 'app:restartIntoVibe');
    // when
    const got = call?.[1]({} as IpcMainInvokeEvent);
    // then
    await expect(got).rejects.toThrow('building vibe: syntax error');
    expect(sendToWindow).toHaveBeenCalledWith('app:vibePhase', 'idle');
    expect(sendToWindow).toHaveBeenCalledWith('app:vibeRestartFailed', 'building vibe: syntax error');
    await expect(call?.[1]({} as IpcMainInvokeEvent)).rejects.toThrow('building vibe: syntax error');
    expect(restart).toHaveBeenCalledTimes(2);
  });

  test('app:mergeMain tells the window a merge is running', async () => {
    // given
    const { sendToWindow } = setup({}, [], 'MPL', {}, [], null, undefined, {
      mergeMain: () => Promise.resolve(),
    });
    const call = handle.mock.calls.find(([channel]) => channel === 'app:mergeMain');
    const phase = handle.mock.calls.find(([channel]) => channel === 'app:vibePhase');
    // when
    await call?.[1]({} as IpcMainInvokeEvent);
    // then
    expect(sendToWindow).toHaveBeenCalledWith('app:vibePhase', 'merging');
    expect(await phase?.[1]({} as IpcMainInvokeEvent)).toBe('merging');
  });

  test('app:mergeMain goes back to idle when the merge ends behind main', async () => {
    // given
    let unmerged: () => void = () => undefined;
    const mergeMain = vi.fn((_r: () => Promise<void>, u: () => void) => {
      unmerged = u;
      return Promise.resolve();
    });
    const { sendToWindow } = setup({}, [], 'MPL', {}, [], null, undefined, { mergeMain });
    const call = handle.mock.calls.find(([channel]) => channel === 'app:mergeMain');
    const phase = handle.mock.calls.find(([channel]) => channel === 'app:vibePhase');
    await call?.[1]({} as IpcMainInvokeEvent);
    // when
    unmerged();
    // then
    expect(await phase?.[1]({} as IpcMainInvokeEvent)).toBe('idle');
    expect(sendToWindow).toHaveBeenCalledWith('app:vibePhase', 'idle');
  });

  test('app:mergeMain keeps the restart going when the merge ends behind main during it', async () => {
    // given
    let unmerged: () => void = () => undefined;
    const mergeMain = vi.fn((_r: () => Promise<void>, u: () => void) => {
      unmerged = u;
      return Promise.resolve();
    });
    setup({}, [], 'MPL', {}, [], null, undefined, {
      mergeMain,
      restartIntoVibe: () => new Promise<void>(() => undefined),
    });
    const merge = handle.mock.calls.find(([channel]) => channel === 'app:mergeMain');
    const restart = handle.mock.calls.find(([channel]) => channel === 'app:restartIntoVibe');
    const phase = handle.mock.calls.find(([channel]) => channel === 'app:vibePhase');
    await merge?.[1]({} as IpcMainInvokeEvent);
    void restart?.[1]({} as IpcMainInvokeEvent);
    // when
    unmerged();
    // then
    expect(await phase?.[1]({} as IpcMainInvokeEvent)).toBe('restarting');
  });

  test('app:mergeMain stays idle when the merge cannot start', async () => {
    // given
    setup({}, [], 'MPL', {}, [], null, undefined, {
      mergeMain: () => Promise.reject(new Error('merging main into vibe: no project is open')),
    });
    const call = handle.mock.calls.find(([channel]) => channel === 'app:mergeMain');
    const phase = handle.mock.calls.find(([channel]) => channel === 'app:vibePhase');
    // when
    const got = call?.[1]({} as IpcMainInvokeEvent);
    // then
    await expect(got).rejects.toThrow('merging main into vibe: no project is open');
    expect(await phase?.[1]({} as IpcMainInvokeEvent)).toBe('idle');
  });

  test('app:restartIntoVibe leaves Maple running when the restart fails', async () => {
    // given
    const restart = () => Promise.reject(new Error('building vibe: syntax error'));
    const { requestQuit } = setup({ t1: 'working' }, [], 'MPL', {}, [], null, undefined, {
      restartIntoVibe: restart,
    });
    const call = handle.mock.calls.find(([channel]) => channel === 'app:restartIntoVibe');
    // when
    const got = call?.[1]({} as IpcMainInvokeEvent);
    // then
    await expect(got).rejects.toThrow('building vibe: syntax error');
    expect(quit).not.toHaveBeenCalled();
    expect(requestQuit().preventDefault).toHaveBeenCalledOnce();
  });

  test('app:restartIntoVibe refuses outside vibe', async () => {
    // given
    setup();
    const call = handle.mock.calls.find(([channel]) => channel === 'app:restartIntoVibe');
    // when
    const got = Promise.resolve().then(() => call?.[1]({} as IpcMainInvokeEvent));
    // then
    await expect(got).rejects.toThrow('restarting into vibe: this Maple is not a vibe build');
    expect(quit).not.toHaveBeenCalled();
  });

  test('app:vibeBehind returns the latest counts', async () => {
    // given
    setup({}, [], 'MPL', {}, [], null, undefined, { vibeBehind: () => ({ maple: 2, dotclaude: 0 }) });
    const call = handle.mock.calls.find(([channel]) => channel === 'app:vibeBehind');
    // when
    const got = await call?.[1]({} as IpcMainInvokeEvent);
    // then
    expect(got).toEqual({ maple: 2, dotclaude: 0 });
  });

  test('app:mergeMain starts the merge with a restart that quits without asking', async () => {
    // given
    const restart = vi.fn(() => Promise.resolve());
    let restartWhenDone: () => Promise<void> = () => Promise.resolve();
    const mergeMain = vi.fn((r: () => Promise<void>) => {
      restartWhenDone = r;
      return Promise.resolve();
    });
    const { requestQuit } = setup({ t1: 'working' }, [], 'MPL', {}, [], null, undefined, {
      mergeMain,
      restartIntoVibe: restart,
    });
    const call = handle.mock.calls.find(([channel]) => channel === 'app:mergeMain');
    await call?.[1]({} as IpcMainInvokeEvent);
    // when
    await restartWhenDone();
    // then
    expect(mergeMain).toHaveBeenCalledOnce();
    expect(restart).toHaveBeenCalledOnce();
    expect(quit).toHaveBeenCalledOnce();
    expect(requestQuit().preventDefault).not.toHaveBeenCalled();
  });

  test('app:mergeMain refuses outside vibe', async () => {
    // given
    setup();
    const call = handle.mock.calls.find(([channel]) => channel === 'app:mergeMain');
    // when
    const got = Promise.resolve().then(() => call?.[1]({} as IpcMainInvokeEvent));
    // then
    await expect(got).rejects.toThrow('merging main into vibe: this Maple is not a vibe build');
  });

  test('app:updateRelease updates, then quits without asking', async () => {
    // given
    const update = vi.fn(() => Promise.resolve());
    const { requestQuit } = setup({ t1: 'working' }, [], 'MPL', {}, [], null, undefined, { updateRelease: update });
    const call = handle.mock.calls.find(([channel]) => channel === 'app:updateRelease');
    // when
    await call?.[1]({} as IpcMainInvokeEvent);
    // then
    expect(update).toHaveBeenCalledOnce();
    expect(quit).toHaveBeenCalledOnce();
    expect(requestQuit().preventDefault).not.toHaveBeenCalled();
  });

  test('app:updateRelease leaves Maple running when the update fails', async () => {
    // given
    const update = () => Promise.reject(new Error('updating Maple: installing: build failed'));
    setup({}, [], 'MPL', {}, [], null, undefined, { updateRelease: update });
    const call = handle.mock.calls.find(([channel]) => channel === 'app:updateRelease');
    // when
    const got = call?.[1]({} as IpcMainInvokeEvent);
    // then
    await expect(got).rejects.toThrow('updating Maple: installing: build failed');
    expect(quit).not.toHaveBeenCalled();
  });

  test('app:updateRelease refuses outside release', async () => {
    // given
    setup();
    const call = handle.mock.calls.find(([channel]) => channel === 'app:updateRelease');
    // when
    const got = Promise.resolve().then(() => call?.[1]({} as IpcMainInvokeEvent));
    // then
    await expect(got).rejects.toThrow('updating Maple: this Maple is not a release build');
  });

  test('app:releaseBehind returns the latest counts', async () => {
    // given
    setup({}, [], 'MPL', {}, [], null, undefined, { releaseBehind: () => ({ maple: 1, dotclaude: 2 }) });
    const call = handle.mock.calls.find(([channel]) => channel === 'app:releaseBehind');
    // when
    const got = await call?.[1]({} as IpcMainInvokeEvent);
    // then
    expect(got).toEqual({ maple: 1, dotclaude: 2 });
  });
});
