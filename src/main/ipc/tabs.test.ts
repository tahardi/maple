import { EventEmitter } from 'node:events';
import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { SessionCost } from '@shared/types/tabs/sessionCost';
import type { IpcDeps } from './index';
import type { TabState } from '@shared/types/tabs/tabState';
import type { TabStatus } from '@shared/types/tabs/tabStatus';
import type { QueueState } from '@shared/types/queue/queueState';
import type { SessionManager } from '@main/sessions/SessionManager';
import type { StartQueue } from '@main/sessions/StartQueue';
import type { StatusEngine } from '@main/sessions/StatusEngine';
import type { Terminals } from '@main/sessions/Terminals';
import { cleanupReview } from '@main/git/reviewWorktree/cleanupReview';
import { registerTabs } from './tabs';
import { fakeRunner } from '@main/testing/fakeRunner';
import type { Runner } from '@main/remote/runner';
import type { SessionList } from '@shared/types/sessionList/sessionList';

type Handler = (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown;

const { handle, on, currentVaults } = vi.hoisted(() => ({
  currentVaults: vi.fn(() => Promise.resolve()),
  handle: vi.fn<(channel: string, handler: Handler) => void>(),
  on: vi.fn<(channel: string, listener: (event: unknown, ...args: unknown[]) => void) => void>(),
}));

vi.mock('electron', () => ({ ipcMain: { handle, on } }));
vi.mock('@main/vault/anchorhold/vaultCatalog', () => ({ currentVaults }));
vi.mock('@main/git/reviewWorktree/cleanupReview', () => ({ cleanupReview: vi.fn(() => Promise.resolve()) }));

const tab: TabState = {
  id: 't1',
  projectKey: 'DIG',
  kind: 'card',
  cardKey: 'DIG-44',
  sessionId: 's1',
  worktreePath: null,
  worktreePaths: [],
};

function fakeSessions() {
  return Object.assign(new EventEmitter(), {
    list: vi.fn(() => [tab]),
    startCard: vi.fn(() => tab),
    openCard: vi.fn(() => tab),
    openPlanner: vi.fn(() => tab),
    openVault: vi.fn(() => tab),
    close: vi.fn(() => Promise.resolve()),
    resume: vi.fn(),
    startFresh: vi.fn(() => Promise.resolve()),
    selectWorktree: vi.fn(),
    get: vi.fn((tabId: string): TabState | null => (tabId === 't1' ? tab : null)),
  });
}

const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

const cost: SessionCost = {
  inputTokens: 1,
  outputTokens: 2,
  cacheWriteTokens: 3,
  cacheReadTokens: 4,
  dollars: 0.5,
};
const sessionCost = vi.fn<(runner: Runner, sessionId: string, root: string) => Promise<SessionCost | null>>(() =>
  Promise.resolve(cost),
);

const status: TabStatus = {
  tabId: 't1',
  dot: 'waiting',
  sessionAlive: true,
  exitCode: null,
  resumeFailed: false,
  sync: null,
};

const queueState: QueueState = {
  cards: [{ projectKey: 'DIG', cardKey: 'DIG-45' }],
  working: 4,
  limit: 4,
  waitingFor: 'room',
  gapSeconds: 90,
  failure: null,
};

function fakeQueue() {
  return Object.assign(new EventEmitter(), {
    add: vi.fn((): TabState | null => tab),
    remove: vi.fn(),
    move: vi.fn(),
    state: vi.fn(() => queueState),
  });
}

const runner = fakeRunner();

const SESSION = '0b8f8f7e-1c2d-4e5f-8a9b-0c1d2e3f4a5b';

const vibeList: SessionList = {
  current: SESSION,
  sessions: [{ sessionId: SESSION, name: 'Vibe: x', startedAt: 1, tabId: 't9', closedAt: null }],
};

function fakeVibe() {
  return {
    open: vi.fn(() => Promise.resolve(null)),
    start: vi.fn(() => Promise.resolve(tab)),
    resume: vi.fn(() => Promise.resolve(tab)),
    list: vi.fn(() => vibeList),
    closed: vi.fn(() => Promise.resolve()),
  };
}

function setup() {
  const sessions = fakeSessions();
  const startQueue = fakeQueue();
  const vibe = fakeVibe();
  const general = fakeVibe();
  const engine = Object.assign(new EventEmitter(), {
    statuses: vi.fn(() => [status]),
    markUnread: vi.fn(),
    markRead: vi.fn(),
  });
  const terminals = { closeTab: vi.fn() };
  const startReview = vi.fn<(projectKey: string, cardKey: string) => Promise<TabState>>(() => Promise.resolve(tab));
  const setActiveTab = vi.fn();
  const sendToWindow = vi.fn();
  const win = { isDestroyed: () => false, webContents: { send: sendToWindow } } as unknown as BrowserWindow;
  registerTabs(
    {
      window: () => win,
      worktreeFor: () => null,
      project: () => Promise.resolve(null),
      sessions: sessions as unknown as SessionManager,
      terminals: terminals as unknown as Terminals,
      status: engine as unknown as StatusEngine,
      setActiveTab,
      setZoom: () => Promise.resolve(),
      configLoaded: () => Promise.resolve(),
      setLastProject: () => Promise.resolve(),
      lastProject: () => Promise.resolve(null),
      setSeen: () => Promise.resolve(),
      seen: () => Promise.resolve({}),
      startQueue: startQueue as unknown as StartQueue,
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
      runner,
      home: '/home/dev',
      startReview,
      warnings: () => [],
      xenaStatus: () => null,
      lists: { vibe, general } as unknown as IpcDeps['lists'],
      channel: () => Promise.reject(new Error('reading channel: not faked')),
      switchChannel: () => Promise.resolve(),
      vibeMoves: () => null,
      restartIntoVibe: null,
      vibeBehind: () => null,
      mergeMain: null,
      releaseBehind: () => null,
      updateRelease: null,
      dictation: {} as never,
    },
    logger,
    sessionCost,
  );
  return { sessions, terminals, engine, setActiveTab, sendToWindow, startQueue, startReview, vibe, general };
}

function invoke(channel: string, ...args: unknown[]): unknown {
  const call = handle.mock.calls.find(([name]) => name === channel);
  if (!call) {
    throw new Error(`finding handler: ${channel} is not registered`);
  }
  return call[1]({} as IpcMainInvokeEvent, ...args);
}

describe('registerTabs', () => {
  let dir = '';

  beforeEach(async () => {
    vi.clearAllMocks();
    dir = await mkdtemp(join(tmpdir(), 'maple-tabs-'));
    vi.stubEnv('MAPLE_CONFIG_DIR', dir);
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true, maxRetries: 5 });
  });

  test.each([
    { channel: 'tabs:list', args: [], method: 'list', want: [], result: [tab] },
    {
      channel: 'tabs:openCard',
      args: ['DIG', 'DIG-44'],
      method: 'openCard',
      want: ['DIG', 'DIG-44', null],
      result: tab,
    },
    { channel: 'tabs:openPlanner', args: ['DIG'], method: 'openPlanner', want: ['DIG', null], result: tab },
    { channel: 'tabs:openVault', args: ['DIG'], method: 'openVault', want: ['DIG', null], result: tab },
    { channel: 'tabs:resume', args: ['t1'], method: 'resume', want: ['t1'], result: undefined },
    { channel: 'tabs:startFresh', args: ['t1'], method: 'startFresh', want: ['t1'], result: undefined },
    {
      channel: 'tabs:selectWorktree',
      args: ['t1', '/wts/a'],
      method: 'selectWorktree',
      want: ['t1', '/wts/a'],
      result: undefined,
    },
  ] as const)('$channel calls $method', async ({ channel, args, method, want, result }) => {
    // given
    const { sessions } = setup();
    // when
    const got = await invoke(channel, ...args);
    // then
    expect(sessions[method]).toHaveBeenCalledWith(...want);
    expect(got).toEqual(result);
  });

  test.each([
    { name: 'a tab', result: tab },
    { name: 'null', result: null },
  ])('tabs:startCard adds the card to the start queue and returns its result: $name', ({ result }) => {
    // given
    const { sessions, startQueue } = setup();
    startQueue.add.mockReturnValue(result);
    // when
    const got = invoke('tabs:startCard', 'DIG', 'DIG-44');
    // then
    expect(startQueue.add).toHaveBeenCalledWith('DIG', 'DIG-44');
    expect(sessions.startCard).not.toHaveBeenCalled();
    expect(got).toEqual(result);
  });

  test('tabs:startCard logs a failed start at warn and rethrows', () => {
    // given
    const { startQueue } = setup();
    startQueue.add.mockImplementation(() => {
      throw new Error('finding project: NOPE');
    });
    // when
    const run = () => invoke('tabs:startCard', 'NOPE', 'NOPE-1');
    // then
    expect(run).toThrow('finding project: NOPE');
    expect(logger.warn).toHaveBeenCalledWith('session', 'failed', {
      operation: 'tabs:startCard',
      args: ['NOPE', 'NOPE-1'],
      error: 'finding project: NOPE',
    });
  });

  test('tabs:startQueue returns the queue state', () => {
    // given
    setup();
    // when
    const got = invoke('tabs:startQueue');
    // then
    expect(got).toEqual(queueState);
  });

  test('tabs:unqueue removes the card from the queue', () => {
    // given
    const { startQueue } = setup();
    // when
    invoke('tabs:unqueue', 'DIG-45');
    // then
    expect(startQueue.remove).toHaveBeenCalledWith('DIG-45');
  });

  test('tabs:moveQueued moves the card to the index', () => {
    // given
    const { startQueue } = setup();
    // when
    invoke('tabs:moveQueued', 'DIG-45', 2);
    // then
    expect(startQueue.move).toHaveBeenCalledWith('DIG-45', 2);
  });

  test.each([
    { name: 'a negative index', index: -1 },
    { name: 'a fraction', index: 1.5 },
  ])('tabs:moveQueued rejects $name', ({ index }) => {
    // given
    const { startQueue } = setup();
    // when
    const run = () => invoke('tabs:moveQueued', 'DIG-45', index);
    // then
    expect(run).toThrow('handling tabs:moveQueued: arguments are invalid');
    expect(startQueue.move).not.toHaveBeenCalled();
  });

  test('a queue change is sent to the window', () => {
    // given
    const { startQueue, sendToWindow } = setup();
    // when
    startQueue.emit('changed', queueState);
    // then
    expect(sendToWindow).toHaveBeenCalledWith('tabs:queue', queueState);
  });

  test('tabs:selectWorktree rejects an empty path', () => {
    // given
    const { sessions } = setup();
    // when
    const run = () => invoke('tabs:selectWorktree', 't1', '');
    // then
    expect(run).toThrow('handling tabs:selectWorktree: arguments are invalid');
    expect(sessions.selectWorktree).not.toHaveBeenCalled();
  });

  test('tabs:close asks to confirm when the tab is working and not forced', async () => {
    // given
    const { sessions, engine } = setup();
    engine.statuses.mockReturnValue([{ ...status, dot: 'working' }]);
    // when
    const got = await invoke('tabs:close', 't1', false);
    // then
    expect(sessions.close).not.toHaveBeenCalled();
    expect(got).toEqual({ closed: false, needsConfirm: true });
  });

  test.each([
    { name: 'a working tab when forced', dot: 'working', force: true },
    { name: 'an idle tab', dot: 'idle', force: false },
  ] as const)('tabs:close closes $name', async ({ dot, force }) => {
    // given
    const { sessions, engine } = setup();
    engine.statuses.mockReturnValue([{ ...status, dot }]);
    // when
    const got = await invoke('tabs:close', 't1', force);
    // then
    expect(sessions.close).toHaveBeenCalledWith('t1');
    expect(got).toEqual({ closed: true, needsConfirm: false });
  });

  test.each([
    { channel: 'tabs:close', args: ['t1', false], method: 'close' },
    { channel: 'tabs:startFresh', args: ['t1'], method: 'startFresh' },
  ] as const)('$channel waits for the session before it resolves', async ({ channel, args, method }) => {
    // given
    const { sessions } = setup();
    let finish: () => void = () => undefined;
    sessions[method].mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    let settled = false;
    // when
    const got = Promise.resolve(invoke(channel, ...args)).then(() => {
      settled = true;
    });
    await Promise.resolve();
    await Promise.resolve();
    // then
    expect(settled).toBe(false);
    finish();
    await got;
    expect(settled).toBe(true);
  });

  test('tabs:close closes the tab shell', async () => {
    // given
    const { terminals } = setup();
    // when
    await invoke('tabs:close', 't1', false);
    // then
    expect(terminals.closeTab).toHaveBeenCalledWith('t1');
  });

  test('tabs:close keeps the shell when asking to confirm', async () => {
    // given
    const { terminals, engine } = setup();
    engine.statuses.mockReturnValue([{ ...status, dot: 'working' }]);
    // when
    await invoke('tabs:close', 't1', false);
    // then
    expect(terminals.closeTab).not.toHaveBeenCalled();
  });

  test('a changed tab list is sent to the window', () => {
    // given
    const { sessions, sendToWindow } = setup();
    // when
    sessions.emit('changed', [tab]);
    // then
    expect(sendToWindow).toHaveBeenCalledWith('tabs:changed', [tab]);
  });

  test('tabs:cost returns the cost of the tab session', async () => {
    // given
    setup();
    // when
    const result = await invoke('tabs:cost', 't1');
    // then
    expect(sessionCost).toHaveBeenCalledWith(runner, 's1', '/home/dev/.claude/projects');
    expect(result).toEqual(cost);
  });

  test('tabs:cost for an unknown tab returns null', async () => {
    // given
    setup();
    // when
    const result = await invoke('tabs:cost', 'nope');
    // then
    expect(sessionCost).not.toHaveBeenCalled();
    expect(result).toBeNull();
  });

  test('tabs:cost logs a failure at warn and rethrows', async () => {
    // given
    setup();
    sessionCost.mockRejectedValueOnce(new Error('reading transcript: gone'));
    // when
    const result = invoke('tabs:cost', 't1');
    // then
    await expect(result).rejects.toThrow('reading transcript: gone');
    expect(logger.warn).toHaveBeenCalledWith('session', 'failed', {
      operation: 'tabs:cost',
      args: ['t1'],
      error: 'reading transcript: gone',
    });
  });

  test('tabs:statuses returns the engine statuses', () => {
    // given
    setup();
    // when
    const got = invoke('tabs:statuses');
    // then
    expect(got).toEqual([status]);
  });

  test('a status change is sent to the window', () => {
    // given
    const { engine, sendToWindow } = setup();
    // when
    engine.emit('status', status, 'working');
    // then
    expect(sendToWindow).toHaveBeenCalledWith('tabs:status', status);
  });

  test.each(['t1', null])('tabs:setActive records %s as the active tab', (tabId) => {
    // given
    const { setActiveTab } = setup();
    const listener = on.mock.calls.find(([name]) => name === 'tabs:setActive')?.[1];
    // when
    listener?.({}, tabId);
    // then
    expect(setActiveTab).toHaveBeenCalledWith(tabId);
  });

  test('tabs:markRead asks the status engine to mark the tab read', () => {
    // given
    const { engine } = setup();
    const listener = on.mock.calls.find(([name]) => name === 'tabs:markRead')?.[1];
    // when
    listener?.({}, 't1');
    // then
    expect(engine.markRead).toHaveBeenCalledWith('t1');
  });

  test('tabs:markUnread asks the status engine to mark the tab unread', () => {
    // given
    const { engine } = setup();
    const listener = on.mock.calls.find(([name]) => name === 'tabs:markUnread')?.[1];
    // when
    listener?.({}, 't1', true);
    // then
    expect(engine.markUnread).toHaveBeenCalledWith('t1', true);
  });

  test('tabs:setActive points the vault gateway at that tab session', async () => {
    // given
    setup();
    const listener = on.mock.calls.find(([name]) => name === 'tabs:setActive')?.[1];

    // when
    listener?.({}, 't1');

    // then
    await vi.waitFor(async () => {
      expect(await readFile(join(dir, 'snapshots', 'session'), 'utf8')).toBe('s1\n');
    });
  });

  test.each([
    { name: 'with no tab', tabId: null },
    { name: 'for a tab it does not know', tabId: 't9' },
  ])('tabs:setActive clears the session file $name', async ({ tabId }) => {
    // given
    setup();
    const listener = on.mock.calls.find(([name]) => name === 'tabs:setActive')?.[1];
    await mkdir(join(dir, 'snapshots'), { recursive: true });
    await writeFile(join(dir, 'snapshots', 'session'), 's1\n');

    // when
    listener?.({}, tabId);

    // then
    await vi.waitFor(async () => {
      expect(await readdir(join(dir, 'snapshots'))).toEqual([]);
    });
  });

  test.each([
    { name: 'another tab is working', statuses: [{ ...status, tabId: 't2', dot: 'working' as const }] },
    { name: 'the tab has no status', statuses: [] },
  ])('tabs:close closes without asking when $name', async ({ statuses }) => {
    // given
    const { sessions, engine } = setup();
    engine.statuses.mockReturnValue(statuses);
    // when
    const got = await invoke('tabs:close', 't1', false);
    // then
    expect(sessions.close).toHaveBeenCalledWith('t1');
    expect(got).toEqual({ closed: true, needsConfirm: false });
  });

  test.each([
    { channel: 'tabs:openCard', args: ['NOPE', 'NOPE-1'], method: 'openCard' },
    { channel: 'tabs:openPlanner', args: ['NOPE'], method: 'openPlanner' },
    { channel: 'tabs:resume', args: ['gone'], method: 'resume' },
    { channel: 'tabs:startFresh', args: ['gone'], method: 'startFresh' },
  ] as const)('$channel logs a failure at warn and rethrows', ({ channel, args, method }) => {
    // given
    const { sessions } = setup();
    sessions[method].mockImplementation(() => {
      throw new Error('finding tab: gone');
    });
    // when
    const run = () => invoke(channel, ...args);
    // then
    expect(run).toThrow('finding tab: gone');
    expect(logger.warn).toHaveBeenCalledWith('session', 'failed', {
      operation: channel,
      args: [...args],
      error: 'finding tab: gone',
    });
  });

  test('tabs:openVault logs a failure at warn and rethrows', async () => {
    // given
    const { sessions } = setup();
    sessions.openVault.mockImplementation(() => {
      throw new Error('finding project: NOPE');
    });
    // when
    const run = invoke('tabs:openVault', 'NOPE');
    // then
    await expect(run).rejects.toThrow('finding project: NOPE');
    expect(logger.warn).toHaveBeenCalledWith('session', 'failed', {
      operation: 'tabs:openVault',
      args: ['NOPE'],
      error: 'finding project: NOPE',
    });
  });

  test('tabs:openVault reads the vaults before it opens the vault tab', async () => {
    // given
    const { sessions } = setup();
    const order: string[] = [];
    currentVaults.mockImplementationOnce(() => {
      order.push('vaults');
      return Promise.reject(new Error("reading vaults: anchorhold is not installed or not on Maple's PATH"));
    });
    sessions.openVault.mockImplementationOnce(() => {
      order.push('open');
      return tab;
    });
    // when
    const got = await invoke('tabs:openVault', 'DIG');
    // then
    expect(order).toEqual(['vaults', 'open']);
    expect(got).toEqual(tab);
  });

  test('tabs:reviewCard opens the review through startReview', async () => {
    // given
    const { startReview } = setup();
    // when
    const got = await invoke('tabs:reviewCard', 'DIG', 'DIG-44');
    // then
    expect(startReview).toHaveBeenCalledWith('DIG', 'DIG-44');
    expect(got).toEqual(tab);
  });

  test('tabs:close on a review tab removes its review worktree after closing', async () => {
    // given
    const { sessions } = setup();
    const worktreePaths = ['/wts/dig-days-dig-44-review'];
    let open: TabState | null = { ...tab, review: true, worktreePaths };
    sessions.get.mockImplementation(() => open);
    sessions.close.mockImplementation(() => {
      open = null;
      return Promise.resolve();
    });
    // when
    await invoke('tabs:close', 't1', true);
    // then
    expect(cleanupReview).toHaveBeenCalledExactlyOnceWith(runner, 'DIG-44', worktreePaths, logger);
    expect(sessions.close.mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(cleanupReview).mock.invocationCallOrder[0],
    );
  });

  test('tabs:close on a review tab that still needs a confirm removes no worktree', async () => {
    // given
    const { sessions, engine } = setup();
    sessions.get.mockReturnValue({ ...tab, review: true });
    engine.statuses.mockReturnValue([{ ...status, dot: 'working' }]);
    // when
    const got = await invoke('tabs:close', 't1', false);
    // then
    expect(got).toEqual({ closed: false, needsConfirm: true });
    expect(cleanupReview).not.toHaveBeenCalled();
  });

  test('tabs:close on a plain card tab removes no worktree', async () => {
    // given
    const { sessions } = setup();
    // when
    await invoke('tabs:close', 't1', true);
    // then
    expect(sessions.close).toHaveBeenCalledWith('t1');
    expect(cleanupReview).not.toHaveBeenCalled();
  });

  test('tabs:close tells every session list the tab closed', async () => {
    // given
    const { vibe, general } = setup();
    // when
    await invoke('tabs:close', 't1', true);
    // then
    expect(vibe.closed).toHaveBeenCalledWith('t1');
    expect(general.closed).toHaveBeenCalledWith('t1');
  });

  test('tabs:close that still needs a confirm marks no session closed', async () => {
    // given
    const { vibe, general, engine } = setup();
    engine.statuses.mockReturnValue([{ ...status, dot: 'working' }]);
    // when
    await invoke('tabs:close', 't1', false);
    // then
    expect(vibe.closed).not.toHaveBeenCalled();
    expect(general.closed).not.toHaveBeenCalled();
  });

  test('tabs:close logs a list that fails to record the close and still tells the others', async () => {
    // given
    const { vibe, general } = setup();
    vibe.closed.mockRejectedValueOnce(new Error('writing sessions: disk full'));
    // when
    const got = await invoke('tabs:close', 't1', true);
    // then
    expect(got).toEqual({ closed: true, needsConfirm: false });
    expect(general.closed).toHaveBeenCalledWith('t1');
    expect(logger.warn).toHaveBeenCalledWith('session', 'failed', {
      operation: 'recordClosedSession',
      tabId: 't1',
      error: 'writing sessions: disk full',
    });
  });

  test.each(['vibe', 'general'] as const)('tabs:startListed starts a named %s session', async (kind) => {
    // given
    const lists = setup();
    // when
    const got = await invoke('tabs:startListed', kind, 'DIG', '  fix the tab bar ');
    // then
    expect(lists[kind].start).toHaveBeenCalledWith('DIG', 'fix the tab bar');
    expect(got).toEqual(tab);
  });

  test.each(['', '   ', 'a'.repeat(61), 'a\nb'])('tabs:startListed rejects the name %j', (text) => {
    // given
    const { vibe } = setup();
    // when
    const run = () => invoke('tabs:startListed', 'vibe', 'DIG', text);
    // then
    expect(run).toThrow('handling tabs:startListed: arguments are invalid');
    expect(vibe.start).not.toHaveBeenCalled();
  });

  test('tabs:startListed rejects an unknown list', () => {
    // given
    setup();
    // when
    const run = () => invoke('tabs:startListed', 'card', 'DIG', 'x');
    // then
    expect(run).toThrow('handling tabs:startListed: arguments are invalid');
  });

  test('tabs:resumeListed resumes the session', async () => {
    // given
    const { general } = setup();
    // when
    const got = await invoke('tabs:resumeListed', 'general', 'DIG', SESSION);
    // then
    expect(general.resume).toHaveBeenCalledWith('DIG', SESSION);
    expect(got).toEqual(tab);
  });

  test('tabs:resumeListed rejects a session id that is not a uuid', () => {
    // given
    const { vibe } = setup();
    // when
    const run = () => invoke('tabs:resumeListed', 'vibe', 'DIG', '../x');
    // then
    expect(run).toThrow('handling tabs:resumeListed: arguments are invalid');
    expect(vibe.resume).not.toHaveBeenCalled();
  });

  test('tabs:openList opens the open sessions of that list', async () => {
    // given
    const { vibe } = setup();
    // when
    const got = await invoke('tabs:openList', 'vibe', 'DIG');
    // then
    expect(vibe.open).toHaveBeenCalledWith('DIG');
    expect(got).toBeNull();
  });

  test('tabs:sessionList returns the list', async () => {
    // given
    setup();
    // when
    const got = await invoke('tabs:sessionList', 'vibe');
    // then
    expect(got).toEqual(vibeList);
  });
});
