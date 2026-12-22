import { EventEmitter } from 'node:events';
import type { IpcMainInvokeEvent } from 'electron';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { IPC_CHANNELS, type ChannelKind } from '@shared/api/mapleApi';
import { SessionManager } from '@main/sessions/SessionManager';
import { StatusEngine } from '@main/sessions/StatusEngine';
import { Terminals } from '@main/sessions/Terminals';
import type { StartQueue } from '@main/sessions/StartQueue';
import { registerIpc } from './index';
import type { Dictation } from '@main/dictation/Dictation';
import { fakeRunner } from '@main/testing/fakeRunner';
import type { IpcDeps as ListsDeps } from './index';

type Handler = (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown;

const { handle, on } = vi.hoisted(() => ({
  handle: vi.fn<(channel: string, handler: Handler) => void>(),
  on: vi.fn<(channel: string, listener: (event: unknown, ...args: unknown[]) => void) => void>(),
}));

vi.mock('electron', () => ({
  ipcMain: { handle, on },
  app: { on: vi.fn(), quit: vi.fn() },
  Menu: { setApplicationMenu: vi.fn(), buildFromTemplate: vi.fn() },
}));
vi.mock('@main/app/config/config', () => ({
  loadConfig: () => Promise.resolve({ data: null, error: null, fetchedAt: null }),
}));

function channelsOf(kind: ChannelKind): string[] {
  return Object.entries(IPC_CHANNELS).flatMap(([area, methods]) =>
    Object.entries(methods)
      .filter(([, methodKind]) => methodKind === kind)
      .map(([method]) => `${area}:${method}`),
  );
}

const shownDrafts = { version: 1, card: 'MPL-1', headSha: 'a'.repeat(40), summary: 'Looks close.', comments: [] };

describe('registerIpc', () => {
  const sessions = new SessionManager({
    config: vi.fn(),
    save: vi.fn(),
    closedSessions: {},
    uuid: vi.fn(),
    tmuxConf: '',
    endTmux: vi.fn(),
    reconnect: vi.fn(() => Promise.resolve(true)),
    runner: fakeRunner(),
    home: '/home/dev',
    hooks: null,
    saveVaultDir: () => '/tmp/vault',
  });
  const status = new StatusEngine({
    sessions,
    getCard: vi.fn(),
    prFor: vi.fn(),
    waitLimitMs: () => 60_000,
    savedDots: {},
  });
  const deps = {
    window: () => null,
    worktreeFor: () => null,
    project: () => Promise.resolve(null),
    sessions,
    terminals: new Terminals({ runner: fakeRunner() }),
    status,
    setActiveTab: vi.fn(),
    warnings: () => [],
    xenaStatus: () => null,
    notificationsChoice: () => null,
    setNotifications: vi.fn(),
    setZoom: vi.fn(),
    configLoaded: () => Promise.resolve(),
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
    dictation: { menu: () => [], settings: vi.fn(), onChanged: vi.fn() } as unknown as Dictation,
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
  };

  sessions.setMaxListeners(0);
  status.setMaxListeners(0);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('registers exactly one handler per request channel', () => {
    // given
    const expected = channelsOf('invoke').sort();
    // when
    registerIpc(deps);
    // then
    const registered = handle.mock.calls.map(([channel]) => channel);
    expect(registered.sort()).toEqual(expected);
  });

  test('registers no PR conversation channels', () => {
    // given
    const expected = [
      'pr:approve',
      'pr:comment',
      'pr:comments',
      'pr:diffLines',
      'pr:get',
      'pr:open',
      'pr:readFile',
      'pr:reply',
      'pr:resolve',
      'pr:review',
      'pr:search',
      'pr:submitReview',
    ];
    // when
    registerIpc(deps);
    // then
    const registered = handle.mock.calls.map(([name]) => name).filter((name) => name.startsWith('pr:'));
    expect(registered.sort()).toEqual(expected);
  });

  test('registers exactly one listener per send channel', () => {
    // given
    const expected = channelsOf('send').sort();
    // when
    registerIpc(deps);
    // then
    const registered = on.mock.calls.map(([channel]) => channel);
    expect(registered.sort()).toEqual(expected);
  });

  test.each([
    { channel: 'jira:sprint', args: [7] },
    { channel: 'jira:people', args: [7] },
    { channel: 'jira:me', args: ['x'] },
    { channel: 'tabs:startCard', args: ['MPL', '../../myself?'] },
    { channel: 'tabs:startCard', args: ['mpl', 'MPL-1'] },
    { channel: 'tabs:openCard', args: ['MPL', '--help'] },
    { channel: 'tabs:reviewCard', args: ['MPL', '--help'] },
    { channel: 'tabs:openPlanner', args: [{}] },
    { channel: 'tabs:openVault', args: [{}] },
    { channel: 'tabs:openVault', args: ['dig'] },
    { channel: 'tabs:close', args: ['t1', 'yes'] },
    { channel: 'tabs:resume', args: [null] },
    { channel: 'tabs:startFresh', args: [1] },
    { channel: 'session:backlog', args: [1] },
    { channel: 'vault:write', args: ['a.md', 5] },
    { channel: 'vault:write', args: [5, 'x'] },
    { channel: 'vault:write', args: ['a.md', 'x'.repeat(2_097_153)] },
    { channel: 'repo:changes', args: [['t1']] },
    { channel: 'repo:listFiles', args: [''] },
    { channel: 'repo:info', args: [''] },
    { channel: 'repo:readFile', args: ['t1', 5] },
    { channel: 'pr:get', args: [1] },
    { channel: 'pr:approve', args: ['t1', 'extra'] },
    { channel: 'pr:submitReview', args: ['t1', 'COMMENT', shownDrafts] },
    { channel: 'pr:submitReview', args: ['t1', 'APPROVE', { ...shownDrafts, headSha: 'xyz' }] },
    { channel: 'pr:comment', args: ['t1', 'a.ts', null, 0, 'x'] },
    { channel: 'pr:comment', args: ['t1', 'a.ts', null, 1.5, 'x'] },
    { channel: 'pr:comment', args: ['t1', '', null, 1, 'x'] },
    { channel: 'pr:comment', args: ['t1', 'a.ts', null, 1, ''] },
    { channel: 'pr:comment', args: ['t1', 'a.ts', 0, 3, 'x'] },
    { channel: 'pr:comment', args: ['t1', 'a.ts', 1.5, 3, 'x'] },
    { channel: 'pr:comment', args: ['t1', 'a.ts', 3, 3, 'x'] },
    { channel: 'pr:comment', args: ['t1', 'a.ts', 4, 3, 'x'] },
    { channel: 'pr:reply', args: ['t1', 0, 'x'] },
    { channel: 'pr:reply', args: ['t1', 1.5, 'x'] },
    { channel: 'pr:reply', args: ['t1', 1, ''] },
    { channel: 'pr:reply', args: ['t1', 1, 'x'.repeat(65_537)] },
    { channel: 'pr:resolve', args: ['t1', '', true] },
    { channel: 'pr:resolve', args: ['t1', 5, true] },
    { channel: 'pr:resolve', args: ['t1', 'PRRT_1'] },
    { channel: 'pr:resolve', args: ['t1', 'PRRT_1', 'yes'] },
    { channel: 'pr:comments', args: [1] },
    { channel: 'pr:diffLines', args: [1] },
    { channel: 'reviews:drafts', args: [1] },
    { channel: 'app:setNotifications', args: ['yes'] },
    { channel: 'xena:run', args: ['rebuild'] },
    { channel: 'xena:saveSettings', args: ['vm', {}] },
    { channel: 'xena:saveSettings', args: ['audit', []] },
  ])('$channel rejects invalid arguments $args', async ({ channel, args }) => {
    // given
    registerIpc(deps);
    const handler = handle.mock.calls.find(([name]) => name === channel)?.[1];
    // when
    const got = Promise.resolve().then(() => handler?.({} as IpcMainInvokeEvent, ...args));
    // then
    await expect(got).rejects.toThrow(`handling ${channel}: arguments are invalid`);
  });

  test.each([
    { channel: 'tabs:setActive', args: [5], spy: () => deps.setActiveTab },
    { channel: 'session:write', args: ['t1', 5], spy: () => vi.spyOn(sessions, 'write') },
    { channel: 'session:resize', args: ['t1', 80, 1e9], spy: () => vi.spyOn(sessions, 'resize') },
    { channel: 'session:sendPrompt', args: ['t1', {}], spy: () => vi.spyOn(sessions, 'sendPrompt') },
  ])('$channel drops invalid arguments $args', ({ channel, args, spy }) => {
    // given
    const target = spy();
    registerIpc(deps);
    const listener = on.mock.calls.find(([name]) => name === channel)?.[1];
    // when
    listener?.({}, ...args);
    // then
    expect(listener).toBeDefined();
    expect(target).not.toHaveBeenCalled();
  });
});
