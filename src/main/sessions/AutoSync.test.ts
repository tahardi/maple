import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { syncPrompt } from '@shared/prompts/syncPrompt';
import type { Card } from '@shared/types/jira/card';
import type { Fetched } from '@shared/types/app/fetched';
import type { PrInfo } from '@shared/types/github/prInfo';
import type { TabState } from '@shared/types/tabs/tabState';
import type { TabStatus } from '@shared/types/tabs/tabStatus';
import { AutoSync, LOOKUP_TIMEOUT_MS, POLL_MS } from './AutoSync';
import type { SessionManager } from './SessionManager';
import { StatusEngine } from './StatusEngine';

const cardTab = (id: string, cardKey: string, worktreePath: string | null): TabState => ({
  id,
  projectKey: 'DIG',
  kind: 'card',
  cardKey,
  sessionId: `s-${id}`,
  worktreePath,
  worktreePaths: [],
});

const card = (key: string, status: Card['status'] = 'In Review'): Card => ({
  key,
  summary: 'Card',
  status,
  points: 1,
  labels: [],
  blockedBy: [],
  epic: null,
  assignee: null,
  descriptionMd: '',
  url: `https://example.atlassian.net/browse/${key}`,
});

const openPr: PrInfo = {
  number: 3,
  url: 'https://github.com/o/r/pull/3',
  title: 'PR',
  state: 'OPEN',
  deviations: null,
  needsTaylor: null,
  cardImpacts: null,
  body: '',
  headSha: 'a'.repeat(40),
  mergeable: 'MERGEABLE',
  checks: { passed: 2, failed: 0, pending: 0, total: 2, runs: [] },
};

const conflicting: PrInfo = { ...openPr, mergeable: 'CONFLICTING' };

const fetched = (pr: PrInfo | null): Fetched<PrInfo> => ({
  data: pr,
  error: null,
  fetchedAt: '2026-11-12T00:00:00.000Z',
});

type Overrides = {
  tabs?: TabState[];
  getCard?: (key: string) => Promise<Card>;
  prFor?: (tabId: string, worktree: string) => Promise<Fetched<PrInfo>>;
};

function setup(overrides: Overrides = {}) {
  const tabs = overrides.tabs ?? [cardTab('t1', 'DIG-44', '/wts/dig-44')];
  const sessions = Object.assign(new EventEmitter(), {
    get: vi.fn((id: string) => tabs.find((t) => t.id === id) ?? null),
    list: vi.fn(() => tabs),
    sendPrompt: vi.fn(),
  });
  const getCard = vi.fn(overrides.getCard ?? ((key: string) => Promise.resolve(card(key))));
  const prFor = vi.fn(overrides.prFor ?? (() => Promise.resolve(fetched(openPr))));
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const status = new StatusEngine({
    sessions: sessions as unknown as SessionManager,
    getCard,
    prFor,
    waitLimitMs: () => 60_000,
    savedDots: {},
    logger,
  });
  const states: Record<string, PrInfo | null> = {};
  const pr = vi.fn((_tabId: string, worktree: string) =>
    Promise.resolve(fetched(worktree in states ? states[worktree] : conflicting)),
  );
  const auto = new AutoSync({
    sessions: sessions as unknown as SessionManager,
    status,
    getCard,
    pr,
    logger,
  });
  const emitted: TabStatus[] = [];
  status.on('status', (s) => {
    emitted.push(s);
  });
  for (const tab of tabs) {
    sessions.emit('spawn', tab.id, true, false);
  }
  const syncOf = (tabId: string) => status.statuses().find((s) => s.tabId === tabId)?.sync;
  const activate = async (tabId: string | null) => {
    auto.activate(tabId);
    await vi.advanceTimersByTimeAsync(0);
  };
  const stop = async (tabId: string) => {
    status.hook({ tabId, event: 'Stop', notificationType: null });
    await vi.waitFor(() => {
      expect(status.statuses().find((s) => s.tabId === tabId)?.dot).not.toBe('working');
    });
  };
  const syncTurn = async (tabId: string) => {
    status.hook({ tabId, event: 'UserPromptSubmit', notificationType: null });
    await stop(tabId);
  };
  return { sessions, status, auto, states, pr, logger, emitted, syncOf, activate, stop, syncTurn };
}

describe('AutoSync', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('a hidden tab is never checked', async () => {
    // given
    const { auto, sessions, pr, stop } = setup();
    await stop('t1');
    // when
    await auto.check();
    // then
    expect(pr).not.toHaveBeenCalled();
    expect(sessions.sendPrompt).not.toHaveBeenCalled();
  });

  test('switching to an idle In Review tab whose PR conflicts prompts it and marks it syncing', async () => {
    // given
    const { sessions, syncOf, activate, stop } = setup();
    await stop('t1');
    // when
    await activate('t1');
    // then
    expect(sessions.sendPrompt).toHaveBeenCalledWith('t1', syncPrompt('DIG-44', ['/wts/dig-44']));
    expect(syncOf('t1')).toBe('syncing');
  });

  test.each([{ mergeable: 'MERGEABLE' as const }, { mergeable: 'UNKNOWN' as const }])(
    'switching to a tab whose PR is $mergeable sends nothing',
    async ({ mergeable }) => {
      // given
      const { sessions, states, syncOf, activate, stop } = setup();
      states['/wts/dig-44'] = { ...conflicting, mergeable };
      await stop('t1');
      // when
      await activate('t1');
      // then
      expect(sessions.sendPrompt).not.toHaveBeenCalled();
      expect(syncOf('t1')).toBeNull();
    },
  );

  test.each([
    { case: 'card is In Progress', cardStatus: 'In Progress' as const, noPr: false, exits: false, tab: undefined },
    { case: 'PR is not open', cardStatus: 'In Review' as const, noPr: true, exits: false, tab: undefined },
    { case: 'session is not alive', cardStatus: 'In Review' as const, noPr: false, exits: true, tab: undefined },
    {
      case: 'tab has no worktree',
      cardStatus: 'In Review' as const,
      noPr: false,
      exits: false,
      tab: cardTab('t1', 'DIG-44', null),
    },
    {
      case: 'tab is a planner',
      cardStatus: 'In Review' as const,
      noPr: false,
      exits: false,
      tab: { ...cardTab('t1', 'DIG-44', '/wts/dig-44'), kind: 'planner' as const, cardKey: null },
    },
  ])('switching skips a tab whose $case', async ({ cardStatus, noPr, exits, tab }) => {
    // given
    const { sessions, states, syncOf, activate, stop } = setup({
      tabs: tab === undefined ? undefined : [tab],
      getCard: (key) => Promise.resolve(card(key, cardStatus)),
    });
    if (noPr) {
      states['/wts/dig-44'] = null;
    }
    await stop('t1');
    if (exits) {
      sessions.emit('exit', 't1', 0);
    }
    // when
    await activate('t1');
    // then
    expect(sessions.sendPrompt).not.toHaveBeenCalled();
    expect(syncOf('t1')).toBeNull();
  });

  test.each([{ state: 'MERGED' as const }, { state: 'CLOSED' as const }])(
    'a $state PR that conflicts is never prompted',
    async ({ state }) => {
      // given
      const { sessions, states, syncOf, activate, stop } = setup();
      states['/wts/dig-44'] = { ...conflicting, state };
      await stop('t1');
      // when
      await activate('t1');
      // then
      expect(sessions.sendPrompt).not.toHaveBeenCalled();
      expect(syncOf('t1')).toBeNull();
    },
  );

  test('a multi-repo card names only the worktrees that conflict', async () => {
    // given
    const tab = { ...cardTab('t1', 'DIG-44', null), worktreePaths: ['/wts/a', '/wts/b'] };
    const { sessions, states, activate, stop } = setup({ tabs: [tab] });
    states['/wts/a'] = { ...conflicting, mergeable: 'MERGEABLE' };
    await stop('t1');
    // when
    await activate('t1');
    // then
    expect(sessions.sendPrompt.mock.calls).toEqual([['t1', syncPrompt('DIG-44', ['/wts/b'])]]);
  });

  test('a conflict that appears while the tab is active is caught on the next poll', async () => {
    // given
    const { auto, sessions, states, activate, stop } = setup();
    states['/wts/dig-44'] = { ...conflicting, mergeable: 'MERGEABLE' };
    await stop('t1');
    await activate('t1');
    const stopPolling = auto.start();
    states['/wts/dig-44'] = conflicting;
    // when
    await vi.advanceTimersByTimeAsync(POLL_MS);
    stopPolling();
    // then
    expect(sessions.sendPrompt.mock.calls).toEqual([['t1', syncPrompt('DIG-44', ['/wts/dig-44'])]]);
  });

  test('the same conflict on the same PR head prompts once', async () => {
    // given
    const { auto, sessions, activate, syncTurn } = setup();
    await syncTurn('t1');
    await activate('t1');
    await syncTurn('t1');
    // when
    await activate('t1');
    await auto.check();
    // then
    expect(sessions.sendPrompt).toHaveBeenCalledTimes(1);
  });

  test('a conflict on a new PR head prompts again', async () => {
    // given
    const { auto, sessions, states, activate, syncTurn } = setup();
    await syncTurn('t1');
    await activate('t1');
    await syncTurn('t1');
    states['/wts/dig-44'] = { ...conflicting, headSha: 'b'.repeat(40) };
    // when
    await auto.check();
    // then
    expect(sessions.sendPrompt).toHaveBeenCalledTimes(2);
  });

  test('switching away stops the checks', async () => {
    // given
    const { auto, pr, activate } = setup();
    await activate('t1');
    const stopPolling = auto.start();
    // when
    await activate(null);
    await vi.advanceTimersByTimeAsync(POLL_MS);
    stopPolling();
    // then
    expect(pr).toHaveBeenCalledTimes(1);
  });

  test('a failed PR poll warns and checks the other worktrees', async () => {
    // given
    const tab = { ...cardTab('t1', 'DIG-44', null), worktreePaths: ['/wts/a', '/wts/b'] };
    const { sessions, pr, logger, activate, stop } = setup({ tabs: [tab] });
    pr.mockImplementationOnce(() => Promise.resolve({ data: null, error: 'listing PRs: down', fetchedAt: null }));
    await stop('t1');
    // when
    await activate('t1');
    // then
    expect(logger.warn).toHaveBeenCalledWith('session', 'auto-sync failed', {
      operation: 'pr',
      worktree: '/wts/a',
      error: 'listing PRs: down',
    });
    expect(sessions.sendPrompt).toHaveBeenCalledWith('t1', syncPrompt('DIG-44', ['/wts/b']));
  });

  test('a failed PR poll that still holds a conflicting PR warns and sends nothing', async () => {
    // given
    const { sessions, pr, logger, syncOf, activate, stop } = setup();
    pr.mockResolvedValue({ data: conflicting, error: 'listing PRs: down', fetchedAt: null });
    await stop('t1');
    // when
    await activate('t1');
    // then
    expect(logger.warn).toHaveBeenCalledWith('session', 'auto-sync failed', {
      operation: 'pr',
      worktree: '/wts/dig-44',
      error: 'listing PRs: down',
    });
    expect(sessions.sendPrompt).not.toHaveBeenCalled();
    expect(syncOf('t1')).toBeNull();
  });

  test('start checks the active tab every 2 minutes until stopped', async () => {
    // given
    const { auto, pr, activate } = setup();
    await activate('t1');
    // when
    const stopPolling = auto.start();
    await vi.advanceTimersByTimeAsync(0);
    const first = pr.mock.calls.length;
    await vi.advanceTimersByTimeAsync(POLL_MS);
    const second = pr.mock.calls.length;
    stopPolling();
    await vi.advanceTimersByTimeAsync(POLL_MS);
    // then
    expect([first, second, pr.mock.calls.length]).toEqual([1, 2, 2]);
  });

  test('a failed card lookup warns and sends nothing', async () => {
    // given
    const { sessions, pr, logger, activate, stop } = setup({
      getCard: () => Promise.reject(new Error('boom')),
    });
    await stop('t1');
    // when
    await activate('t1');
    // then
    expect(logger.warn).toHaveBeenCalledWith('session', 'auto-sync failed', {
      operation: 'getCard',
      card: 'DIG-44',
      error: 'boom',
    });
    expect(pr).not.toHaveBeenCalled();
    expect(sessions.sendPrompt).not.toHaveBeenCalled();
  });

  test('a PR read that never settles times out and later checks still run', async () => {
    // given
    const { auto, pr, logger, activate } = setup();
    pr.mockImplementationOnce(() => new Promise(() => undefined));
    await activate('t1');
    // when
    await vi.advanceTimersByTimeAsync(LOOKUP_TIMEOUT_MS);
    await auto.check();
    // then
    expect(logger.warn).toHaveBeenCalledWith('session', 'auto-sync failed', {
      operation: 'pr',
      worktree: '/wts/dig-44',
      error: `timing out after ${String(LOOKUP_TIMEOUT_MS / 1000)}s`,
    });
    expect(pr).toHaveBeenCalledTimes(2);
  });

  test('a second conflict found while queued is added to the prompt', async () => {
    // given
    const tab = { ...cardTab('t1', 'DIG-44', null), worktreePaths: ['/wts/a', '/wts/b'] };
    const { auto, sessions, status, states, activate, stop } = setup({ tabs: [tab] });
    states['/wts/b'] = { ...conflicting, mergeable: 'MERGEABLE' };
    status.hook({ tabId: 't1', event: 'UserPromptSubmit', notificationType: null });
    await activate('t1');
    states['/wts/b'] = conflicting;
    await auto.check();
    // when
    await stop('t1');
    // then
    expect(sessions.sendPrompt.mock.calls).toEqual([['t1', syncPrompt('DIG-44', ['/wts/a', '/wts/b'])]]);
  });

  test('a queued tab whose session exits is prompted after it respawns', async () => {
    // given
    const { auto, sessions, status, activate, stop } = setup();
    status.hook({ tabId: 't1', event: 'UserPromptSubmit', notificationType: null });
    await activate('t1');
    sessions.emit('exit', 't1', 0);
    await vi.advanceTimersByTimeAsync(0);
    sessions.emit('spawn', 't1', true, false);
    await stop('t1');
    // when
    await auto.check();
    // then
    expect(sessions.sendPrompt).toHaveBeenCalledWith('t1', syncPrompt('DIG-44', ['/wts/dig-44']));
  });

  test('a syncing tab whose session exits is prompted after it respawns', async () => {
    // given
    const { auto, sessions, status, activate, stop } = setup();
    await stop('t1');
    await activate('t1');
    status.hook({ tabId: 't1', event: 'UserPromptSubmit', notificationType: null });
    sessions.emit('exit', 't1', 1);
    await vi.advanceTimersByTimeAsync(0);
    sessions.emit('spawn', 't1', true, false);
    await stop('t1');
    // when
    await auto.check();
    // then
    expect(sessions.sendPrompt).toHaveBeenCalledTimes(2);
  });

  test('switching away cancels a queued sync and checks the tab again on return', async () => {
    // given
    const { sessions, status, syncOf, activate, stop } = setup({
      tabs: [cardTab('t1', 'DIG-44', '/wts/dig-44'), cardTab('t2', 'DIG-45', '/wts/dig-45')],
    });
    status.hook({ tabId: 't1', event: 'UserPromptSubmit', notificationType: null });
    await stop('t2');
    await activate('t1');
    await activate('t2');
    const hidden = syncOf('t1');
    await stop('t1');
    const promptsWhileHidden = sessions.sendPrompt.mock.calls.filter(([id]) => id === 't1').length;
    // when
    await activate('t1');
    // then
    expect({ hidden, promptsWhileHidden }).toEqual({ hidden: null, promptsWhileHidden: 0 });
    expect(sessions.sendPrompt).toHaveBeenCalledWith('t1', syncPrompt('DIG-44', ['/wts/dig-44']));
  });

  test('switching away leaves a sync that was already sent running', async () => {
    // given
    const { sessions, status, syncOf, activate, stop } = setup({
      tabs: [cardTab('t1', 'DIG-44', '/wts/dig-44'), cardTab('t2', 'DIG-45', '/wts/dig-45')],
    });
    await stop('t1');
    await activate('t1');
    status.hook({ tabId: 't1', event: 'UserPromptSubmit', notificationType: null });
    // when
    await activate(null);
    // then
    expect(syncOf('t1')).toBe('syncing');
    expect(sessions.sendPrompt).toHaveBeenCalledTimes(1);
  });

  test('a check that starts while another runs does nothing', async () => {
    // given
    const { auto, pr, activate } = setup();
    let release: () => void = () => undefined;
    pr.mockImplementation(
      () =>
        new Promise((resolve) => {
          release = () => {
            resolve(fetched(conflicting));
          };
        }),
    );
    await activate('t1');
    // when
    await auto.check();
    // then
    expect(pr).toHaveBeenCalledTimes(1);
    release();
    await vi.advanceTimersByTimeAsync(0);
  });

  test('switching tabs during a check checks the new tab and never the hidden one', async () => {
    // given
    const { sessions, pr, activate, stop } = setup({
      tabs: [cardTab('t1', 'DIG-44', '/wts/dig-44'), cardTab('t2', 'DIG-45', '/wts/dig-45')],
    });
    await stop('t1');
    await stop('t2');
    let release: () => void = () => undefined;
    pr.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => {
            resolve(fetched(conflicting));
          };
        }),
    );
    await activate('t1');
    await activate('t2');
    // when
    release();
    await vi.advanceTimersByTimeAsync(0);
    // then
    expect(sessions.sendPrompt.mock.calls).toEqual([['t2', syncPrompt('DIG-45', ['/wts/dig-45'])]]);
  });

  test('listeners see syncing last when an idle tab is synced', async () => {
    // given
    const { emitted, activate, stop } = setup();
    await stop('t1');
    // when
    await activate('t1');
    // then
    expect(emitted.at(-1)?.sync).toBe('syncing');
  });

  test('a conflicting working tab is queued and sent when it goes idle', async () => {
    // given
    const { sessions, status, syncOf, activate, stop } = setup();
    status.hook({ tabId: 't1', event: 'UserPromptSubmit', notificationType: null });
    // when
    await activate('t1');
    const queued = { sync: syncOf('t1'), prompts: sessions.sendPrompt.mock.calls.length };
    await stop('t1');
    // then
    expect(queued).toEqual({ sync: 'queued', prompts: 0 });
    expect(sessions.sendPrompt).toHaveBeenCalledTimes(1);
    expect(syncOf('t1')).toBe('syncing');
  });

  test('syncing clears when the sync turn ends', async () => {
    // given
    const { status, syncOf, activate, stop } = setup();
    await stop('t1');
    await activate('t1');
    status.hook({ tabId: 't1', event: 'UserPromptSubmit', notificationType: null });
    // when
    await stop('t1');
    // then
    expect(syncOf('t1')).toBeNull();
  });

  test.each([
    { sync: 'queued', working: true },
    { sync: 'syncing', working: false },
  ])('a $sync tab whose session exits has no sync state', async ({ working }) => {
    // given
    const { sessions, status, syncOf, activate, stop } = setup();
    if (working) {
      status.hook({ tabId: 't1', event: 'UserPromptSubmit', notificationType: null });
    } else {
      await stop('t1');
    }
    await activate('t1');
    // when
    sessions.emit('exit', 't1', 0);
    await vi.advanceTimersByTimeAsync(0);
    // then
    expect(syncOf('t1')).toBeNull();
  });

  test('a waiting tab with a question prompt open is sent the prompt only after its turn stops', async () => {
    // given
    const { sessions, status, syncOf, activate, stop } = setup();
    await stop('t1');
    status.hook({ tabId: 't1', event: 'Notification', notificationType: 'permission_prompt' });
    // when
    await activate('t1');
    const queued = { sync: syncOf('t1'), prompts: sessions.sendPrompt.mock.calls.length };
    status.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    // then
    expect(queued).toEqual({ sync: 'queued', prompts: 0 });
    await vi.waitFor(() => {
      expect(sessions.sendPrompt).toHaveBeenCalledWith('t1', syncPrompt('DIG-44', ['/wts/dig-44']));
    });
  });

  test('a waiting tab with failed checks is sent the prompt', async () => {
    // given
    const failing = { ...openPr, checks: { ...openPr.checks, failed: 1 } };
    const { sessions, status, activate, stop } = setup({ prFor: () => Promise.resolve(fetched(failing)) });
    await stop('t1');
    // when
    await activate('t1');
    // then
    expect(status.statuses()[0]?.dot).toBe('waiting');
    expect(sessions.sendPrompt).toHaveBeenCalledWith('t1', syncPrompt('DIG-44', ['/wts/dig-44']));
  });

  test('a review tab is never synced', async () => {
    // given
    const { sessions, pr, syncOf, activate, stop } = setup({
      tabs: [{ ...cardTab('t1', 'DIG-44', '/wts/dig-44'), review: true }],
    });
    await stop('t1');
    // when
    await activate('t1');
    // then
    expect(pr).not.toHaveBeenCalled();
    expect(sessions.sendPrompt).not.toHaveBeenCalled();
    expect(syncOf('t1')).toBeNull();
  });
});
