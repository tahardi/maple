import { EventEmitter } from 'node:events';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { Card } from '@shared/types/jira/card';
import type { Fetched } from '@shared/types/app/fetched';
import type { PrInfo } from '@shared/types/github/prInfo';
import type { Dot } from '@shared/types/tabs/dot';
import type { TabState } from '@shared/types/tabs/tabState';
import type { TabStatus } from '@shared/types/tabs/tabStatus';
import type { SessionManager } from './SessionManager';
import { StatusEngine } from './StatusEngine';

const cardTab: TabState = {
  id: 't1',
  projectKey: 'DIG',
  kind: 'card',
  cardKey: 'DIG-44',
  sessionId: 's1',
  worktreePath: '/wts/dig-44',
  worktreePaths: ['/wts/dig-44'],
};

const card: Card = {
  key: 'DIG-44',
  summary: 'Card',
  status: 'In Review',
  points: 1,
  labels: [],
  blockedBy: [],
  epic: null,
  assignee: null,
  descriptionMd: '',
  url: 'https://example.atlassian.net/browse/DIG-44',
};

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

const noWorktreeTab: TabState = { ...cardTab, worktreePath: null, worktreePaths: [] };
const plannerTab: TabState = { ...cardTab, kind: 'planner', cardKey: null };
const failingPr: PrInfo = { ...openPr, number: 4, checks: { ...openPr.checks, failed: 1 } };
const mergedPr: PrInfo = { ...openPr, number: 5, state: 'MERGED' };
const twoRepoTab: TabState = {
  ...cardTab,
  worktreePath: '/wts/dig-days-dig-44',
  worktreePaths: ['/wts/dig-days-dig-44', '/wts/halo-dig-44'],
};

const fetchedAt = '2026-11-12T00:00:00.000Z';

function got(pr: PrInfo | null): Promise<Fetched<PrInfo>> {
  return Promise.resolve({ data: pr, error: null, fetchedAt });
}

function perWorktree(a: PrInfo | null, b: PrInfo | null) {
  return (_tabId: string, worktree: string) => got(worktree === '/wts/dig-days-dig-44' ? a : b);
}

const WAIT_LIMIT_MS = 60_000;

function deferredCard() {
  const pending: (() => void)[] = [];
  const getCard = () =>
    new Promise<Card>((resolve) => {
      pending.push(() => {
        resolve(card);
      });
    });
  return {
    getCard,
    release: () => {
      for (const resolve of pending.splice(0)) {
        resolve();
      }
    },
  };
}

type Overrides = {
  tab?: TabState | null;
  getCard?: () => Promise<Card>;
  prFor?: (tabId: string, worktree: string) => Promise<Fetched<PrInfo>>;
  savedDots?: Record<string, Dot>;
};

function setup(overrides: Overrides = {}) {
  const tab = overrides.tab === undefined ? cardTab : overrides.tab;
  const sessions = Object.assign(new EventEmitter(), { get: vi.fn(() => tab) });
  const getCard = vi.fn(overrides.getCard ?? (() => Promise.resolve(card)));
  const prFor = vi.fn(overrides.prFor ?? (() => got(openPr)));
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const engine = new StatusEngine({
    sessions: sessions as unknown as SessionManager,
    getCard,
    prFor,
    waitLimitMs: () => WAIT_LIMIT_MS,
    savedDots: overrides.savedDots ?? {},
    logger,
  });
  const emitted: TabStatus[] = [];
  engine.on('status', (s) => {
    emitted.push(s);
  });
  return { sessions, engine, emitted, getCard, prFor, logger };
}

describe('StatusEngine', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test('a new tab has no sync state', () => {
    // given
    const { sessions, emitted } = setup();
    // when
    sessions.emit('spawn', 't1', true);
    // then
    expect(emitted.at(-1)?.sync).toBeNull();
  });

  test('setSync emits the tab status with the new sync state and the same dot', () => {
    // given
    const { sessions, engine } = setup();
    sessions.emit('spawn', 't1', false);
    const seen: [TabStatus, string][] = [];
    engine.on('status', (s, prev) => {
      seen.push([s, prev]);
    });
    // when
    engine.setSync('t1', 'queued');
    // then
    expect(seen).toEqual([[expect.objectContaining({ tabId: 't1', sync: 'queued', dot: 'idle' }), 'idle']]);
  });

  test('setSync on an unknown tab emits nothing', () => {
    // given
    const { engine, emitted } = setup();
    // when
    engine.setSync('nope', 'queued');
    // then
    expect(emitted).toEqual([]);
  });

  test('setSync to the current state emits nothing', () => {
    // given
    const { sessions, engine, emitted } = setup();
    sessions.emit('spawn', 't1', true);
    const before = emitted.length;
    // when
    engine.setSync('t1', null);
    // then
    expect(emitted).toHaveLength(before);
  });

  test.each([
    { name: 'a permission prompt', events: ['permission'], want: true },
    { name: 'a permission prompt then a new prompt', events: ['permission', 'prompt'], want: false },
    { name: 'only a prompt', events: ['prompt'], want: false },
  ])('asking after $name is $want', ({ events, want }) => {
    // given
    const { sessions, engine } = setup();
    sessions.emit('spawn', 't1', false);
    // when
    for (const event of events) {
      engine.hook(
        event === 'permission'
          ? { tabId: 't1', event: 'Notification', notificationType: 'permission_prompt' }
          : { tabId: 't1', event: 'UserPromptSubmit', notificationType: null },
      );
    }
    // then
    expect(engine.asking('t1')).toBe(want);
  });

  test('asking clears when the turn stops', async () => {
    // given
    const { sessions, engine, emitted } = setup();
    sessions.emit('spawn', 't1', false);
    engine.hook({ tabId: 't1', event: 'Notification', notificationType: 'permission_prompt' });
    // when
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    // then
    await vi.waitFor(() => {
      expect(emitted.at(-1)?.dot).toBe('ready');
    });
    expect(engine.asking('t1')).toBe(false);
  });

  test('a respawn clears the sync state', () => {
    // given
    const { sessions, engine, emitted } = setup();
    sessions.emit('spawn', 't1', true);
    engine.setSync('t1', 'queued');
    // when
    sessions.emit('spawn', 't1', true);
    // then
    expect(emitted.at(-1)?.sync).toBeNull();
  });

  test.each([
    { prompted: true, want: 'working' },
    { prompted: false, want: 'idle' },
  ])('a tab spawned with prompt $prompted starts $want', ({ prompted, want }) => {
    // given
    const { sessions, engine } = setup();
    // when
    sessions.emit('spawn', 't1', prompted);
    // then
    expect(engine.statuses()).toEqual([
      { tabId: 't1', dot: want, sessionAlive: true, exitCode: null, resumeFailed: false, sync: null },
    ]);
  });

  test('an unprompted spawn of a Done card tab emits merged', async () => {
    // given
    const { sessions, emitted, prFor } = setup({ getCard: () => Promise.resolve({ ...card, status: 'Done' }) });
    // when
    sessions.emit('spawn', 't1', false);
    // then
    await vi.waitFor(() => {
      expect(emitted.at(-1)?.dot).toBe('merged');
    });
    expect(prFor).not.toHaveBeenCalled();
  });

  test.each([
    { status: 'To Do', name: 'no PR', tab: cardTab, pr: null, want: 'waiting', prCalls: 0 },
    { status: 'In Progress', name: 'no PR', tab: cardTab, pr: null, want: 'waiting', prCalls: 0 },
    { status: 'In Review', name: 'an open PR', tab: cardTab, pr: openPr, want: 'ready', prCalls: 1 },
    { status: 'In Review', name: 'no PR', tab: cardTab, pr: null, want: 'waiting', prCalls: 1 },
    {
      status: 'In Review',
      name: 'a failed check',
      tab: cardTab,
      pr: { ...openPr, checks: { ...openPr.checks, failed: 1 } },
      want: 'waiting',
      prCalls: 1,
    },
    {
      status: 'In Review',
      name: 'no worktree',
      tab: noWorktreeTab,
      pr: openPr,
      want: 'waiting',
      prCalls: 0,
    },
    { status: 'Done', name: 'an open PR', tab: cardTab, pr: openPr, want: 'merged', prCalls: 0 },
  ] as const)(
    'a resumed spawn of a $status card with $name restores $want',
    async ({ status, tab, pr, want, prCalls }) => {
      // given
      const { sessions, emitted, prFor } = setup({
        tab,
        getCard: () => Promise.resolve({ ...card, status }),
        prFor: () => got(pr),
      });
      // when
      sessions.emit('spawn', 't1', false, true);
      // then
      await vi.waitFor(() => {
        expect(emitted.at(-1)?.dot).toBe(want);
      });
      expect(prFor).toHaveBeenCalledTimes(prCalls);
    },
  );

  test('a resumed spawn reads the worktree after the card lookup', async () => {
    // given
    const { sessions, emitted, prFor } = setup();
    sessions.get.mockReturnValueOnce(noWorktreeTab);
    // when
    sessions.emit('spawn', 't1', false, true);
    // then
    await vi.waitFor(() => {
      expect(emitted.at(-1)?.dot).toBe('ready');
    });
    expect(prFor).toHaveBeenCalledWith('t1', '/wts/dig-44');
  });

  test('a fresh unprompted spawn of a card that is not Done stays idle', async () => {
    // given
    const { sessions, engine, emitted, getCard } = setup({
      getCard: () => Promise.resolve({ ...card, status: 'In Progress' }),
    });
    // when
    sessions.emit('spawn', 't1', false, false);
    // then
    await vi.waitFor(() => {
      expect(getCard).toHaveBeenCalledWith('DIG-44');
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(emitted.map((s) => s.dot)).toEqual(['idle']);
    expect(engine.statuses()[0]?.dot).toBe('idle');
  });

  test('a restored dot reports no change to notifications', async () => {
    // given
    const { sessions, engine } = setup({ getCard: () => Promise.resolve({ ...card, status: 'In Progress' }) });
    const events: [string, string][] = [];
    engine.on('status', (s, prev) => {
      events.push([s.dot, prev]);
    });
    // when
    sessions.emit('spawn', 't1', false, true);
    // then
    await vi.waitFor(() => {
      expect(events.at(-1)).toEqual(['waiting', 'waiting']);
    });
  });

  test('a failed PR lookup during a resumed spawn stays idle and warns', async () => {
    // given
    const error = new Error('fetching pr: down');
    const { sessions, engine, emitted, logger } = setup({ prFor: () => Promise.reject(error) });
    // when
    sessions.emit('spawn', 't1', false, true);
    // then
    await vi.waitFor(() => {
      expect(logger.warn).toHaveBeenCalledWith('gh', 'failed', { operation: 'prFor', error: error.message });
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(emitted.map((s) => s.dot)).toEqual(['idle']);
    expect(engine.statuses()[0]?.dot).toBe('idle');
  });

  test('a prompted spawn does not look up the card', async () => {
    // given
    const { sessions, getCard } = setup();
    // when
    sessions.emit('spawn', 't1', true);
    await new Promise((resolve) => setTimeout(resolve, 10));
    // then
    expect(getCard).not.toHaveBeenCalled();
  });

  test('an unprompted spawn with a failed card lookup stays idle and warns', async () => {
    // given
    const { sessions, engine, emitted, logger } = setup({
      getCard: () => Promise.reject(new Error('fetching card: down')),
    });
    // when
    sessions.emit('spawn', 't1', false);
    // then
    await vi.waitFor(() => {
      expect(logger.warn).toHaveBeenCalledWith('jira', 'failed', {
        operation: 'getCard',
        error: 'fetching card: down',
      });
    });
    expect(emitted.map((s) => s.dot)).toEqual(['idle']);
    expect(engine.statuses()[0]?.dot).toBe('idle');
  });

  test.each([
    { name: 'a planner tab', tab: { ...cardTab, kind: 'planner', cardKey: null, worktreePath: null } as const },
    { name: 'a card tab without a card key', tab: { ...cardTab, cardKey: null } },
    { name: 'an unknown tab', tab: null },
  ])('an unprompted spawn of $name does not look up a card', async ({ tab }) => {
    // given
    const { sessions, getCard } = setup({ tab });
    // when
    sessions.emit('spawn', 't1', false);
    await new Promise((resolve) => setTimeout(resolve, 10));
    // then
    expect(getCard).not.toHaveBeenCalled();
  });

  test('logs the card status when a spawn restores the merged dot', async () => {
    // given
    const { sessions, logger } = setup({ getCard: () => Promise.resolve({ ...card, status: 'Done' }) });
    // when
    sessions.emit('spawn', 't1', false);
    // then
    await vi.waitFor(() => {
      expect(logger.info).toHaveBeenCalledWith('dot', 'changed', {
        tabId: 't1',
        from: 'idle',
        to: 'merged',
        input: 'spawn',
        cardStatus: 'Done',
        prs: [],
        failedChecks: 0,
      });
    });
  });

  test('a prompt during the spawn lookup wins', async () => {
    // given
    let resolveCard: (c: Card) => void = () => undefined;
    const pending = new Promise<Card>((resolve) => {
      resolveCard = resolve;
    });
    const { sessions, engine, emitted } = setup({ getCard: () => pending });
    sessions.emit('spawn', 't1', false);
    // when
    engine.hook({ tabId: 't1', event: 'UserPromptSubmit', notificationType: null });
    resolveCard({ ...card, status: 'Done' });
    await new Promise((resolve) => setTimeout(resolve, 10));
    // then
    expect(emitted.map((s) => s.dot)).toEqual(['idle', 'working']);
  });

  test('a respawn during the spawn lookup wins', async () => {
    // given
    const lookups: ((c: Card) => void)[] = [];
    const getCard = () =>
      new Promise<Card>((resolve) => {
        lookups.push(resolve);
      });
    const { sessions, engine, getCard: lookup } = setup({ getCard });
    sessions.emit('spawn', 't1', false);
    sessions.emit('spawn', 't1', false);
    lookups[1]?.({ ...card, status: 'In Review' });
    await vi.waitFor(() => {
      expect(lookup).toHaveBeenCalledTimes(2);
    });
    // when
    lookups[0]?.({ ...card, status: 'Done' });
    await new Promise((resolve) => setTimeout(resolve, 10));
    // then
    expect(engine.statuses()[0]?.dot).toBe('idle');
  });

  test('a Stop during the spawn lookup wins', async () => {
    // given
    const lookups: ((c: Card) => void)[] = [];
    const getCard = () =>
      new Promise<Card>((resolve) => {
        lookups.push(resolve);
      });
    const { sessions, engine, emitted } = setup({ getCard, prFor: () => got(null) });
    sessions.emit('spawn', 't1', false);
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    lookups[1]?.({ ...card, status: 'In Progress' });
    await vi.waitFor(() => {
      expect(emitted.at(-1)?.dot).toBe('waiting');
    });
    // when
    lookups[0]?.({ ...card, status: 'Done' });
    await new Promise((resolve) => setTimeout(resolve, 10));
    // then
    expect(engine.statuses()[0]?.dot).toBe('waiting');
  });

  test('a tab closed during the spawn lookup emits nothing more', async () => {
    // given
    let resolveCard: (c: Card) => void = () => undefined;
    const pending = new Promise<Card>((resolve) => {
      resolveCard = resolve;
    });
    const { sessions, engine, emitted } = setup({ getCard: () => pending });
    sessions.emit('spawn', 't1', false);
    sessions.emit('changed', []);
    // when
    resolveCard({ ...card, status: 'Done' });
    await new Promise((resolve) => setTimeout(resolve, 10));
    // then
    expect(emitted.map((s) => s.dot)).toEqual(['idle']);
    expect(engine.statuses()).toEqual([]);
  });

  test('logs a dot change', () => {
    // given
    const { sessions, engine, logger } = setup();
    sessions.emit('spawn', 't1', false);
    // when
    engine.hook({ tabId: 't1', event: 'UserPromptSubmit', notificationType: null });
    // then
    expect(logger.info).toHaveBeenCalledWith('dot', 'changed', {
      tabId: 't1',
      from: 'idle',
      to: 'working',
      input: 'prompt',
    });
  });

  test('a Stop hook for a reviewable card tab emits ready', async () => {
    // given
    const { sessions, engine, emitted } = setup();
    sessions.emit('spawn', 't1', true);
    emitted.length = 0;
    // when
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    // then
    await vi.waitFor(() => {
      expect(emitted).toEqual([
        { tabId: 't1', dot: 'ready', sessionAlive: true, exitCode: null, resumeFailed: false, sync: null },
      ]);
    });
  });

  test.each([
    { name: 'card', getCard: () => Promise.reject(new Error('fetching card: down')), prFor: undefined },
    { name: 'PR', getCard: undefined, prFor: () => Promise.reject(new Error('listing PRs: down')) },
    {
      name: 'PR poll',
      getCard: undefined,
      prFor: () => Promise.resolve({ data: openPr, error: 'listing PRs: down', fetchedAt: null }),
    },
  ])('a Stop hook waits when the $name fetch fails', async ({ getCard, prFor }) => {
    // given
    const { sessions, engine, emitted } = setup({ getCard, prFor });
    sessions.emit('spawn', 't1', true);
    // when
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    // then
    await vi.waitFor(() => {
      expect(emitted.at(-1)?.dot).toBe('waiting');
    });
  });

  test.each([
    { name: 'getCard', scope: 'jira', getCard: () => new Promise<Card>(() => undefined), prFor: undefined },
    { name: 'prFor', scope: 'gh', getCard: undefined, prFor: () => new Promise<Fetched<PrInfo>>(() => undefined) },
  ])(
    'a Stop lookup that never settles gives up and waits after 15 seconds when $name hangs',
    async ({ name, scope, getCard, prFor }) => {
      // given
      vi.useFakeTimers();
      const { sessions, engine, logger } = setup({ getCard, prFor });
      sessions.emit('spawn', 't1', true);
      // when
      engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
      await vi.advanceTimersByTimeAsync(15_000);
      // then
      expect(engine.statuses()[0]?.dot).toBe('waiting');
      expect(logger.warn).toHaveBeenCalledWith(scope, 'failed', { operation: name, error: 'timing out after 15s' });
    },
  );

  test('a Stop lookup that never settles keeps the tab working until 15 seconds pass', async () => {
    // given
    vi.useFakeTimers();
    const { sessions, engine } = setup({ getCard: () => new Promise<Card>(() => undefined) });
    sessions.emit('spawn', 't1', true);
    // when
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    await vi.advanceTimersByTimeAsync(14_999);
    // then
    expect(engine.statuses()[0]?.dot).toBe('working');
  });

  test('a prompt during a Stop lookup that never settles keeps the tab working', async () => {
    // given
    vi.useFakeTimers();
    const { sessions, engine } = setup({ getCard: () => new Promise<Card>(() => undefined) });
    sessions.emit('spawn', 't1', true);
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    // when
    engine.hook({ tabId: 't1', event: 'UserPromptSubmit', notificationType: null });
    await vi.advanceTimersByTimeAsync(15_000);
    // then
    expect(engine.statuses()[0]?.dot).toBe('working');
  });

  test('a Stop lookup that settles before 15 seconds leaves no timer behind', async () => {
    // given
    vi.useFakeTimers();
    const { sessions, engine } = setup();
    sessions.emit('spawn', 't1', true);
    // when
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    await vi.advanceTimersByTimeAsync(0);
    // then
    expect(engine.statuses()[0]?.dot).toBe('ready');
    expect(vi.getTimerCount()).toBe(0);
  });

  test('a spawn lookup that never settles gives up after 15 seconds and stays idle', async () => {
    // given
    vi.useFakeTimers();
    const { sessions, engine, logger } = setup({ getCard: () => new Promise<Card>(() => undefined) });
    // when
    sessions.emit('spawn', 't1', false);
    await vi.advanceTimersByTimeAsync(15_000);
    // then
    expect(engine.statuses()[0]?.dot).toBe('idle');
    expect(logger.warn).toHaveBeenCalledWith('jira', 'failed', {
      operation: 'getCard',
      error: 'timing out after 15s',
    });
  });

  test('a resumed spawn PR lookup that never settles gives up after 15 seconds and stays idle', async () => {
    // given
    vi.useFakeTimers();
    const { sessions, engine, logger } = setup({ prFor: () => new Promise<Fetched<PrInfo>>(() => undefined) });
    // when
    sessions.emit('spawn', 't1', false, true);
    await vi.advanceTimersByTimeAsync(15_000);
    // then
    expect(engine.statuses()[0]?.dot).toBe('idle');
    expect(logger.warn).toHaveBeenCalledWith('gh', 'failed', {
      operation: 'prFor',
      error: 'timing out after 15s',
    });
  });

  test('a prompt during the resumed spawn PR lookup wins', async () => {
    // given
    let resolvePr: (pr: Fetched<PrInfo>) => void = () => undefined;
    const pending = new Promise<Fetched<PrInfo>>((resolve) => {
      resolvePr = resolve;
    });
    const { sessions, engine, emitted, prFor } = setup({ prFor: () => pending });
    sessions.emit('spawn', 't1', false, true);
    await vi.waitFor(() => {
      expect(prFor).toHaveBeenCalled();
    });
    // when
    engine.hook({ tabId: 't1', event: 'UserPromptSubmit', notificationType: null });
    resolvePr({ data: openPr, error: null, fetchedAt });
    await new Promise((resolve) => setTimeout(resolve, 10));
    // then
    expect(emitted.map((s) => s.dot)).toEqual(['idle', 'working']);
  });

  test('an interrupt on a working card tab looks up the card like a Stop', async () => {
    // given
    const { sessions, engine, getCard } = setup();
    sessions.emit('spawn', 't1', true);
    // when
    sessions.emit('interrupt', 't1');
    // then
    await vi.waitFor(() => {
      expect(engine.statuses()[0]?.dot).toBe('ready');
    });
    expect(getCard).toHaveBeenCalledWith('DIG-44');
  });

  test('an interrupt on a working planner tab moves it to idle without a lookup', () => {
    // given
    const planner: TabState = { ...cardTab, kind: 'planner', cardKey: null, worktreePath: null };
    const { sessions, engine, getCard } = setup({ tab: planner });
    sessions.emit('spawn', 't1', true);
    // when
    sessions.emit('interrupt', 't1');
    // then
    expect(engine.statuses()[0]?.dot).toBe('idle');
    expect(getCard).not.toHaveBeenCalled();
  });

  test('an interrupt on an unknown tab changes nothing', () => {
    // given
    const { sessions, engine, emitted, getCard } = setup({ tab: null });
    // when
    sessions.emit('interrupt', 'nope');
    // then
    expect(emitted).toEqual([]);
    expect(engine.statuses()).toEqual([]);
    expect(getCard).not.toHaveBeenCalled();
  });

  test('an interrupt on a tab that is not working changes nothing', async () => {
    // given
    const { sessions, engine, emitted, getCard } = setup();
    sessions.emit('spawn', 't1', false);
    getCard.mockClear();
    // when
    sessions.emit('interrupt', 't1');
    await new Promise((resolve) => setTimeout(resolve, 10));
    // then
    expect(getCard).not.toHaveBeenCalled();
    expect(emitted.map((s) => s.dot)).toEqual(['idle']);
    expect(engine.statuses()[0]?.dot).toBe('idle');
  });

  test('a prompt during the Stop fetch wins', async () => {
    // given
    const { sessions, engine, emitted } = setup();
    sessions.emit('spawn', 't1', false);
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    // when
    engine.hook({ tabId: 't1', event: 'UserPromptSubmit', notificationType: null });
    await new Promise((resolve) => setTimeout(resolve, 10));
    // then
    expect(emitted.map((s) => s.dot)).toEqual(['idle', 'working']);
  });

  test.each([
    { name: 'card', tab: cardTab },
    { name: 'planner', tab: { ...cardTab, kind: 'planner', cardKey: null, worktreePath: null } as const },
  ])('a Stop with a background agent keeps a $name tab working without a lookup', async ({ tab }) => {
    // given
    const { sessions, engine, emitted, getCard, prFor } = setup({ tab });
    sessions.emit('spawn', 't1', true);
    emitted.length = 0;
    // when
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null, backgroundTasks: ['subagent'] });
    await new Promise((resolve) => setTimeout(resolve, 10));
    // then
    expect(emitted).toEqual([]);
    expect(engine.statuses()[0]?.dot).toBe('working');
    expect(getCard).not.toHaveBeenCalled();
    expect(prFor).not.toHaveBeenCalled();
  });

  test.each([
    ['rate_limit', 'limited'],
    ['server_error', 'working'],
  ])('a %s failure leaves the dot %s', (error, want) => {
    // given
    const { sessions, engine, emitted } = setup();
    sessions.emit('spawn', 't1', true);
    // when
    engine.hook({ tabId: 't1', event: 'StopFailure', notificationType: null, error, errorDetails: null });
    // then
    expect(emitted.at(-1)?.dot).toBe(want);
  });

  test('a Stop after a usage limit keeps waiting for the reset', async () => {
    // given
    const { sessions, engine, emitted } = setup();
    sessions.emit('spawn', 't1', true);
    engine.hook({ tabId: 't1', event: 'StopFailure', notificationType: null, error: 'rate_limit' });
    // when
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    await new Promise((resolve) => setTimeout(resolve, 10));
    // then
    expect(emitted.at(-1)?.dot).toBe('limited');
  });

  test('a prompt after a usage limit starts work again', () => {
    // given
    const { sessions, engine, emitted } = setup();
    sessions.emit('spawn', 't1', true);
    engine.hook({ tabId: 't1', event: 'StopFailure', notificationType: null, error: 'rate_limit' });
    // when
    engine.hook({ tabId: 't1', event: 'UserPromptSubmit', notificationType: null });
    // then
    expect(emitted.at(-1)?.dot).toBe('working');
  });

  test('a Stop with a background agent clears a permission wait', () => {
    // given
    const { sessions, engine, emitted, logger } = setup();
    sessions.emit('spawn', 't1', true);
    engine.hook({ tabId: 't1', event: 'Notification', notificationType: 'permission_prompt' });
    // when
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null, backgroundTasks: ['subagent'] });
    // then
    expect(emitted.at(-1)?.dot).toBe('working');
    expect(logger.info).toHaveBeenLastCalledWith('dot', 'changed', {
      tabId: 't1',
      from: 'waiting',
      to: 'working',
      input: 'background',
    });
  });

  test('a Stop with a background agent cancels a Stop lookup in flight', async () => {
    // given
    const { sessions, engine, emitted } = setup();
    sessions.emit('spawn', 't1', true);
    emitted.length = 0;
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    // when
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null, backgroundTasks: ['subagent'] });
    await new Promise((resolve) => setTimeout(resolve, 10));
    // then
    expect(emitted).toEqual([]);
  });

  test('the Stop after the last background agent finishes sets the card dot', async () => {
    // given
    const inProgress = () => Promise.resolve({ ...card, status: 'In Progress' as const });
    const { sessions, engine, emitted } = setup({ getCard: inProgress });
    sessions.emit('spawn', 't1', true);
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null, backgroundTasks: ['subagent'] });
    // when
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null, backgroundTasks: [] });
    // then
    await vi.waitFor(() => {
      expect(emitted.at(-1)?.dot).toBe('waiting');
    });
  });

  test('an interrupt while only a background agent runs keeps the tab working', async () => {
    // given
    const { sessions, engine, emitted, getCard } = setup();
    sessions.emit('spawn', 't1', true);
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null, backgroundTasks: ['subagent'] });
    emitted.length = 0;
    // when
    sessions.emit('interrupt', 't1');
    await new Promise((resolve) => setTimeout(resolve, 10));
    // then
    expect(emitted).toEqual([]);
    expect(getCard).not.toHaveBeenCalled();
  });

  test('an interrupt of a new prompt after a background Stop looks up the card', async () => {
    // given
    const { sessions, engine, getCard } = setup();
    sessions.emit('spawn', 't1', true);
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null, backgroundTasks: ['subagent'] });
    engine.hook({ tabId: 't1', event: 'UserPromptSubmit', notificationType: null });
    // when
    sessions.emit('interrupt', 't1');
    // then
    await vi.waitFor(() => {
      expect(getCard).toHaveBeenCalledOnce();
    });
  });

  test('a permission prompt after a background Stop emits waiting', () => {
    // given
    const { sessions, engine, emitted } = setup();
    sessions.emit('spawn', 't1', true);
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null, backgroundTasks: ['subagent'] });
    // when
    engine.hook({ tabId: 't1', event: 'Notification', notificationType: 'permission_prompt' });
    // then
    expect(emitted.at(-1)?.dot).toBe('waiting');
  });

  test('a Stop with a background agent leaves an exited tab alone', () => {
    // given
    const { sessions, engine, emitted } = setup();
    sessions.emit('spawn', 't1', true);
    sessions.emit('exit', 't1', 0);
    emitted.length = 0;
    // when
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null, backgroundTasks: ['subagent'] });
    // then
    expect(emitted).toEqual([]);
    expect(engine.statuses()[0]?.dot).toBe('idle');
  });

  test.each([
    { name: 'a background shell', tasks: ['shell'], crons: 0 },
    { name: 'a scheduled wake-up', tasks: [], crons: 1 },
  ])('$name keeps the tab working until the wait limit', async ({ tasks, crons }) => {
    // given
    vi.useFakeTimers();
    const inProgress = () => Promise.resolve({ ...card, status: 'In Progress' as const });
    const { sessions, engine, emitted, getCard } = setup({ getCard: inProgress });
    sessions.emit('spawn', 't1', true);
    emitted.length = 0;
    // when
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null, backgroundTasks: tasks, crons });
    await vi.advanceTimersByTimeAsync(WAIT_LIMIT_MS - 1);
    // then
    expect(emitted).toEqual([]);
    expect(getCard).not.toHaveBeenCalled();
    // when
    await vi.advanceTimersByTimeAsync(1);
    // then
    expect(emitted.at(-1)?.dot).toBe('waiting');
  });

  test('a running agent has no wait limit even with a background shell', async () => {
    // given
    vi.useFakeTimers();
    const { sessions, engine, getCard } = setup();
    sessions.emit('spawn', 't1', true);
    // when
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null, backgroundTasks: ['shell', 'subagent'] });
    await vi.advanceTimersByTimeAsync(WAIT_LIMIT_MS * 10);
    // then
    expect(getCard).not.toHaveBeenCalled();
    expect(engine.statuses()[0]?.dot).toBe('working');
  });

  test('a later Stop with a background shell restarts the wait limit', async () => {
    // given
    vi.useFakeTimers();
    const { sessions, engine, getCard } = setup();
    sessions.emit('spawn', 't1', true);
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null, backgroundTasks: ['shell'] });
    await vi.advanceTimersByTimeAsync(WAIT_LIMIT_MS - 1);
    // when
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null, backgroundTasks: ['shell'] });
    await vi.advanceTimersByTimeAsync(WAIT_LIMIT_MS - 1);
    // then
    expect(getCard).not.toHaveBeenCalled();
  });

  test.each([
    {
      name: 'a prompt',
      act: ({ engine }: ReturnType<typeof setup>) => {
        engine.hook({ tabId: 't1', event: 'UserPromptSubmit', notificationType: null });
      },
    },
    {
      name: 'an exit',
      act: ({ sessions }: ReturnType<typeof setup>) => {
        sessions.emit('exit', 't1', 0);
      },
    },
    {
      name: 'a respawn',
      act: ({ sessions }: ReturnType<typeof setup>) => {
        sessions.emit('spawn', 't1', true);
      },
    },
    {
      name: 'closing the tab',
      act: ({ sessions }: ReturnType<typeof setup>) => {
        sessions.emit('changed', []);
      },
    },
  ])('$name cancels the wait limit', async ({ act }) => {
    // given
    vi.useFakeTimers();
    const context = setup();
    context.sessions.emit('spawn', 't1', true);
    context.engine.hook({ tabId: 't1', event: 'Stop', notificationType: null, backgroundTasks: ['shell'] });
    // when
    act(context);
    await vi.advanceTimersByTimeAsync(WAIT_LIMIT_MS);
    // then
    expect(context.getCard).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  test('a Stop with an unknown task type warns and sets the card dot', async () => {
    // given
    const { sessions, engine, emitted, logger } = setup();
    sessions.emit('spawn', 't1', true);
    // when
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null, backgroundTasks: ['helper'] });
    // then
    await vi.waitFor(() => {
      expect(emitted.at(-1)?.dot).toBe('ready');
    });
    expect(logger.warn).toHaveBeenCalledWith('hook', 'unknown task type', { tabId: 't1', type: 'helper' });
  });

  test('an unknown tab ignores a Stop with a background agent', () => {
    // given
    const { engine, emitted } = setup();
    // when
    engine.hook({ tabId: 'nope', event: 'Stop', notificationType: null, backgroundTasks: ['subagent'] });
    // then
    expect(emitted).toEqual([]);
  });

  test('a Notification hook with idle_prompt emits nothing', () => {
    // given
    const { sessions, engine, emitted } = setup();
    sessions.emit('spawn', 't1', true);
    emitted.length = 0;
    // when
    engine.hook({ tabId: 't1', event: 'Notification', notificationType: 'idle_prompt' });
    // then
    expect(emitted).toEqual([]);
  });

  test('a permission prompt emits waiting', () => {
    // given
    const { sessions, engine, emitted } = setup();
    sessions.emit('spawn', 't1', true);
    // when
    engine.hook({ tabId: 't1', event: 'Notification', notificationType: 'permission_prompt' });
    // then
    expect(emitted.at(-1)?.dot).toBe('waiting');
  });

  test.each(['merged', 'waiting', 'ready'] as const)('output and keystrokes leave a %s tab alone', async (want) => {
    // given
    const getCard = () =>
      Promise.resolve({ ...card, status: want === 'merged' ? ('Done' as const) : ('In Progress' as const) });
    const prFor = () => got(want === 'ready' ? openPr : null);
    const ready = () => Promise.resolve({ ...card, status: 'In Review' as const });
    const { sessions, engine, emitted } = setup({ getCard: want === 'ready' ? ready : getCard, prFor });
    sessions.emit('spawn', 't1', true);
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    await vi.waitFor(() => {
      expect(emitted.at(-1)?.dot).toBe(want);
    });
    emitted.length = 0;
    // when
    sessions.emit('data', 't1', 'redraw');
    sessions.emit('input', 't1');
    sessions.emit('data', 't1', 'late');
    // then
    expect(emitted).toEqual([]);
    expect(engine.statuses()[0]?.dot).toBe(want);
  });

  test('startup output leaves a new tab idle', () => {
    // given
    const { sessions, engine } = setup();
    sessions.emit('spawn', 't1', false);
    // when
    sessions.emit('data', 't1', 'banner');
    // then
    expect(engine.statuses()[0]?.dot).toBe('idle');
  });

  test('an exit marks the session dead', () => {
    // given
    const { sessions, emitted } = setup();
    sessions.emit('spawn', 't1', false);
    // when
    sessions.emit('exit', 't1', 2);
    // then
    expect(emitted.at(-1)).toEqual({
      tabId: 't1',
      dot: 'idle',
      sessionAlive: false,
      exitCode: 2,
      resumeFailed: false,
      sync: null,
    });
  });

  test('an exit of a working tab marks the session dead and idle in one update', () => {
    // given
    const { sessions, engine } = setup();
    sessions.emit('spawn', 't1', true);
    const listener = vi.fn();
    engine.on('status', listener);
    // when
    sessions.emit('exit', 't1', 2);
    // then
    expect(listener.mock.calls).toEqual([
      [{ tabId: 't1', dot: 'idle', sessionAlive: false, exitCode: 2, resumeFailed: false, sync: null }, 'working'],
    ]);
  });

  test('an exit of a tab waiting for a usage reset marks it idle', () => {
    // given
    const { sessions, engine, emitted } = setup();
    sessions.emit('spawn', 't1', true);
    engine.hook({ tabId: 't1', event: 'StopFailure', notificationType: null, error: 'rate_limit' });
    // when
    sessions.emit('exit', 't1', 0);
    // then
    expect(emitted.at(-1)).toEqual({
      tabId: 't1',
      dot: 'idle',
      sessionAlive: false,
      exitCode: 0,
      resumeFailed: false,
      sync: null,
    });
  });

  test('an exit of a ready tab stays ready', async () => {
    // given
    const { sessions, engine, emitted } = setup();
    sessions.emit('spawn', 't1', true);
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    await vi.waitFor(() => {
      expect(emitted.at(-1)?.dot).toBe('ready');
    });
    // when
    sessions.emit('exit', 't1', 0);
    // then
    expect(emitted.at(-1)).toEqual({
      tabId: 't1',
      dot: 'ready',
      sessionAlive: false,
      exitCode: 0,
      resumeFailed: false,
      sync: null,
    });
  });

  test.each([
    { name: 'a resume exiting 1 after 4999 ms', resumes: true, ms: 4999, code: 1, want: true },
    { name: 'a resume exiting 1 after 5000 ms', resumes: true, ms: 5000, code: 1, want: false },
    { name: 'a resume exiting 0 after 10 ms', resumes: true, ms: 10, code: 0, want: true },
    { name: 'a resume exiting 0 after 5000 ms', resumes: true, ms: 5000, code: 0, want: false },
    { name: 'a resume losing the ssh link after 10 ms', resumes: true, ms: 10, code: 255, want: false },
    { name: 'a fresh session exiting 1 after 10 ms', resumes: false, ms: 10, code: 1, want: false },
  ])('$name sets resumeFailed $want', ({ resumes, ms, code, want }) => {
    // given
    vi.useFakeTimers();
    const { sessions, emitted } = setup();
    sessions.emit('spawn', 't1', false, resumes);
    vi.advanceTimersByTime(ms);
    // when
    sessions.emit('exit', 't1', code);
    // then
    expect(emitted.at(-1)).toEqual({
      tabId: 't1',
      dot: 'idle',
      sessionAlive: false,
      exitCode: code,
      resumeFailed: want,
      sync: null,
    });
  });

  test.each([
    {
      name: 'a resume exiting 1 s after a keystroke that came a minute in',
      resumes: true,
      before: 60_000,
      after: 1000,
      want: true,
    },
    { name: 'a resume exiting 5 s after a keystroke', resumes: true, before: 60_000, after: 5000, want: false },
    { name: 'a fresh session exiting 1 s after a keystroke', resumes: false, before: 60_000, after: 1000, want: false },
  ])('$name sets resumeFailed $want', ({ resumes, before, after, want }) => {
    // given
    vi.useFakeTimers();
    const { sessions, emitted } = setup();
    sessions.emit('spawn', 't1', false, resumes);
    vi.advanceTimersByTime(before);
    sessions.emit('input', 't1');
    vi.advanceTimersByTime(after);
    // when
    sessions.emit('exit', 't1', 0);
    // then
    expect(emitted.at(-1)?.resumeFailed).toBe(want);
  });

  test('a resume that took a prompt does not fail on a later quick exit', () => {
    // given
    vi.useFakeTimers();
    const { sessions, engine, emitted } = setup();
    sessions.emit('spawn', 't1', false, true);
    engine.hook({ tabId: 't1', event: 'UserPromptSubmit', notificationType: null });
    vi.advanceTimersByTime(60_000);
    sessions.emit('input', 't1');
    vi.advanceTimersByTime(1000);
    // when
    sessions.emit('exit', 't1', 0);
    // then
    expect(emitted.at(-1)?.resumeFailed).toBe(false);
  });

  test('a respawn after a failed resume clears resumeFailed', () => {
    // given
    const { sessions, engine } = setup();
    sessions.emit('spawn', 't1', false, true);
    sessions.emit('exit', 't1', 1);
    // when
    sessions.emit('spawn', 't1', true, false);
    // then
    expect(engine.statuses()[0]?.resumeFailed).toBe(false);
  });

  test('a closed tab drops its status', () => {
    // given
    const { sessions, engine } = setup();
    sessions.emit('spawn', 't1', false);
    // when
    sessions.emit('changed', []);
    // then
    expect(engine.statuses()).toEqual([]);
  });

  test('a Stop hook for a card tab looks up the card and every worktree PR', async () => {
    // given
    const { sessions, engine, emitted, getCard, prFor } = setup();
    sessions.emit('spawn', 't1', true);
    // when
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    // then
    await vi.waitFor(() => {
      expect(emitted.at(-1)?.dot).toBe('ready');
    });
    expect(getCard).toHaveBeenCalledWith('DIG-44');
    expect(prFor).toHaveBeenCalledWith('t1', '/wts/dig-44');
  });

  test.each([
    { name: 'Done', status: 'Done', want: 'merged' },
    { name: 'In Progress', status: 'In Progress', want: 'waiting' },
  ] as const)('a Stop hook for a $name card emits $want', async ({ status, want }) => {
    // given
    const { sessions, engine, emitted } = setup({ getCard: () => Promise.resolve({ ...card, status }) });
    sessions.emit('spawn', 't1', true);
    // when
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    // then
    await vi.waitFor(() => {
      expect(emitted.at(-1)?.dot).toBe(want);
    });
  });

  test.each([
    { name: 'both PRs are green', a: openPr, b: openPr, want: 'ready' },
    { name: 'the unselected PR fails checks', a: openPr, b: failingPr, want: 'waiting' },
    { name: 'one PR is merged', a: mergedPr, b: openPr, want: 'ready' },
    { name: 'one worktree has no PR', a: null, b: openPr, want: 'ready' },
  ])('a Stop hook for a card with two worktrees emits $want when $name', async ({ a, b, want }) => {
    // given
    const { sessions, engine, emitted, prFor } = setup({ tab: twoRepoTab, prFor: perWorktree(a, b) });
    sessions.emit('spawn', 't1', true);
    // when
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    // then
    await vi.waitFor(() => {
      expect(emitted.at(-1)?.dot).toBe(want);
    });
    expect(prFor).toHaveBeenCalledWith('t1', '/wts/dig-days-dig-44');
    expect(prFor).toHaveBeenCalledWith('t1', '/wts/halo-dig-44');
  });

  test('a Stop hook for a card with two worktrees waits when one PR lookup fails', async () => {
    // given
    const prFor = (_tabId: string, worktree: string) =>
      worktree === '/wts/halo-dig-44' ? Promise.reject(new Error('listing PRs: down')) : got(openPr);
    const { sessions, engine, emitted } = setup({ tab: twoRepoTab, prFor });
    sessions.emit('spawn', 't1', true);
    // when
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    // then
    await vi.waitFor(() => {
      expect(emitted.at(-1)?.dot).toBe('waiting');
    });
  });

  test('a Stop hook for a restored tab with only a selected worktree looks up its PR', async () => {
    // given
    const { sessions, engine, emitted, prFor } = setup({ tab: { ...cardTab, worktreePaths: [] } });
    sessions.emit('spawn', 't1', true);
    // when
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    // then
    await vi.waitFor(() => {
      expect(emitted.at(-1)?.dot).toBe('ready');
    });
    expect(prFor).toHaveBeenCalledTimes(1);
  });

  test('a resumed spawn checks the PR of every worktree', async () => {
    // given
    const { sessions, engine, prFor } = setup({ tab: twoRepoTab, prFor: perWorktree(openPr, failingPr) });
    // when
    sessions.emit('spawn', 't1', false, true);
    // then
    await vi.waitFor(() => {
      expect(prFor).toHaveBeenCalledWith('t1', '/wts/halo-dig-44');
    });
    await vi.waitFor(() => {
      expect(engine.statuses()[0]?.dot).toBe('waiting');
    });
  });

  test('a Stop hook for a card tab without a worktree skips the PR and waits', async () => {
    // given
    const { sessions, engine, emitted, prFor } = setup({ tab: noWorktreeTab });
    sessions.emit('spawn', 't1', true);
    // when
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    // then
    await vi.waitFor(() => {
      expect(emitted.at(-1)?.dot).toBe('waiting');
    });
    expect(prFor).not.toHaveBeenCalled();
  });

  test.each([
    { kind: 'planner', dot: 'idle' },
    { kind: 'vibe', dot: 'waiting' },
    { kind: 'general', dot: 'waiting' },
  ] as const)('a Stop hook for a $kind tab emits $dot without fetching', ({ kind, dot }) => {
    // given
    const tab: TabState = { ...cardTab, kind, cardKey: null, worktreePath: null };
    const { sessions, engine, emitted, getCard, prFor } = setup({ tab });
    sessions.emit('spawn', 't1', true);
    // when
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    // then
    expect(emitted.at(-1)?.dot).toBe(dot);
    expect(getCard).not.toHaveBeenCalled();
    expect(prFor).not.toHaveBeenCalled();
  });

  test.each([
    { name: 'restores a saved settled dot', saved: 'waiting', resumed: true, want: [['waiting', 'waiting']] },
    { name: 'drops a saved working dot', saved: 'working', resumed: true, want: [['idle', 'idle']] },
    { name: 'ignores the saved dot on a fresh spawn', saved: 'waiting', resumed: false, want: [['idle', 'idle']] },
  ] as const)('a resumed vibe tab $name without notifying', ({ saved, resumed, want }) => {
    // given
    const vibe: TabState = { ...cardTab, kind: 'vibe', cardKey: null, worktreePath: null, worktreePaths: [] };
    const { sessions, engine } = setup({ tab: vibe, savedDots: { t1: saved } });
    const seen: [Dot, Dot][] = [];
    engine.on('status', (s, prev) => {
      seen.push([s.dot, prev]);
    });
    // when
    sessions.emit('spawn', 't1', false, resumed);
    // then
    expect(seen).toEqual(want);
  });

  test.each([
    { kind: 'vibe', from: 'waiting', to: 'idle' },
    { kind: 'general', from: 'waiting', to: 'idle' },
    { kind: 'vibe', from: 'working', to: 'working' },
    { kind: 'card', from: 'waiting', to: 'waiting' },
  ] as const)('leaving a $kind tab that is $from leaves it $to', ({ kind, from, to }) => {
    // given
    const tab: TabState =
      kind === 'card' ? cardTab : { ...cardTab, kind, cardKey: null, worktreePath: null, worktreePaths: [] };
    const saved: Dot = kind === 'card' ? 'idle' : from;
    const { sessions, engine } = setup({ tab, savedDots: { t1: saved } });
    sessions.emit('spawn', 't1', from === 'working', true);
    if (kind === 'card') {
      engine.hook({ tabId: 't1', event: 'Notification', notificationType: 'permission_prompt' });
    }
    // when
    engine.left('t1');
    // then
    expect(engine.statuses()[0]?.dot).toBe(to);
  });

  test.each([
    { name: 'an idle vibe turns waiting', kind: 'vibe', from: 'idle', shown: false, leave: false, to: 'waiting' },
    {
      name: 'a shown vibe stays waiting when left',
      kind: 'vibe',
      from: 'idle',
      shown: true,
      leave: true,
      to: 'waiting',
    },
    {
      name: 'a vibe not shown turns idle when left',
      kind: 'vibe',
      from: 'idle',
      shown: false,
      leave: true,
      to: 'idle',
    },
    { name: 'a working vibe stays working', kind: 'vibe', from: 'working', shown: false, leave: false, to: 'working' },
    { name: 'an idle card tab stays idle', kind: 'card', from: 'idle', shown: false, leave: false, to: 'idle' },
  ] as const)('markUnread: $name', ({ kind, from, shown, leave, to }) => {
    // given
    const tab: TabState =
      kind === 'card' ? cardTab : { ...cardTab, kind, cardKey: null, worktreePath: null, worktreePaths: [] };
    const { sessions, engine } = setup({ tab, getCard: () => new Promise<Card>(() => undefined) });
    sessions.emit('spawn', 't1', from === 'working', true);
    // when
    engine.markUnread('t1', shown);
    if (leave) {
      engine.left('t1');
    }
    // then
    expect(engine.statuses()[0]?.dot).toBe(to);
  });

  test.each([
    { kind: 'vibe', from: 'waiting', to: 'idle' },
    { kind: 'vibe', from: 'working', to: 'working' },
    { kind: 'card', from: 'waiting', to: 'waiting' },
  ] as const)('markRead turns a $from $kind tab $to', ({ kind, from, to }) => {
    // given
    const tab: TabState =
      kind === 'card' ? cardTab : { ...cardTab, kind, cardKey: null, worktreePath: null, worktreePaths: [] };
    const saved: Dot = kind === 'card' ? 'idle' : from;
    const { sessions, engine } = setup({ tab, savedDots: { t1: saved } });
    sessions.emit('spawn', 't1', from === 'working', true);
    if (kind === 'card') {
      engine.hook({ tabId: 't1', event: 'Notification', notificationType: 'permission_prompt' });
    }
    // when
    engine.markRead('t1');
    // then
    expect(engine.statuses()[0]?.dot).toBe(to);
  });

  test('markRead after markUnread lets the next leave go idle', () => {
    // given
    const tab: TabState = { ...cardTab, kind: 'vibe', cardKey: null, worktreePath: null, worktreePaths: [] };
    const { sessions, engine } = setup({ tab });
    sessions.emit('spawn', 't1', false, true);
    engine.markUnread('t1', true);
    engine.markRead('t1');
    engine.markUnread('t1', false);
    // when
    engine.left('t1');
    // then
    expect(engine.statuses()[0]?.dot).toBe('idle');
  });

  test('markUnread keeps a shown vibe waiting for one leave only', () => {
    // given
    const tab: TabState = { ...cardTab, kind: 'vibe', cardKey: null, worktreePath: null, worktreePaths: [] };
    const { sessions, engine } = setup({ tab });
    sessions.emit('spawn', 't1', false, true);
    engine.markUnread('t1', true);
    engine.left('t1');
    // when
    engine.left('t1');
    // then
    expect(engine.statuses()[0]?.dot).toBe('idle');
  });

  test('a resumed card tab ignores its saved dot', () => {
    // given
    const { sessions, engine } = setup({
      getCard: () => new Promise<Card>(() => undefined),
      savedDots: { t1: 'waiting' },
    });
    // when
    sessions.emit('spawn', 't1', false, true);
    // then
    expect(engine.statuses()[0]?.dot).toBe('idle');
  });

  test('logs a restored saved dot', () => {
    // given
    const vibe: TabState = { ...cardTab, kind: 'vibe', cardKey: null, worktreePath: null, worktreePaths: [] };
    const { sessions, logger } = setup({ tab: vibe, savedDots: { t1: 'waiting' } });
    // when
    sessions.emit('spawn', 't1', false, true);
    // then
    expect(logger.info).toHaveBeenCalledWith('dot', 'changed', {
      tabId: 't1',
      from: 'idle',
      to: 'waiting',
      input: 'saved',
    });
  });

  test('dots keeps saved dots of tabs that have not started', () => {
    // given
    const vibe: TabState = { ...cardTab, kind: 'vibe', cardKey: null, worktreePath: null, worktreePaths: [] };
    const { sessions, engine } = setup({ tab: vibe, savedDots: { t1: 'idle', t2: 'waiting' } });
    // when
    sessions.emit('spawn', 't1', true);
    // then
    expect(engine.dots()).toEqual({ t1: 'working', t2: 'waiting' });
  });

  test('restores a saved dot only once', () => {
    // given
    const vibe: TabState = { ...cardTab, kind: 'vibe', cardKey: null, worktreePath: null, worktreePaths: [] };
    const { sessions, engine } = setup({ tab: vibe, savedDots: { t1: 'waiting' } });
    sessions.emit('spawn', 't1', false, true);
    sessions.emit('changed', []);
    // when
    sessions.emit('spawn', 't1', false, true);
    // then
    expect(engine.statuses()[0]?.dot).toBe('idle');
  });

  test.each([
    { event: 'Stop', notificationType: null },
    { event: 'UserPromptSubmit', notificationType: null },
    { event: 'Notification', notificationType: 'permission_prompt' },
  ] as const)('a $event hook for an unknown tab emits nothing', async (hook) => {
    // given
    const { engine, emitted, getCard } = setup({ tab: null });
    // when
    engine.hook({ tabId: 'nope', ...hook });
    await new Promise((resolve) => setTimeout(resolve, 10));
    // then
    expect(emitted).toEqual([]);
    expect(getCard).not.toHaveBeenCalled();
  });

  test('a prompt for a working tab emits nothing', () => {
    // given
    const { sessions, engine, emitted } = setup();
    sessions.emit('spawn', 't1', true);
    emitted.length = 0;
    // when
    engine.hook({ tabId: 't1', event: 'UserPromptSubmit', notificationType: null });
    // then
    expect(emitted).toEqual([]);
  });

  test('a status change reports the previous dot', () => {
    // given
    const { sessions, engine } = setup();
    sessions.emit('spawn', 't1', true);
    const listener = vi.fn();
    engine.on('status', listener);
    // when
    engine.hook({ tabId: 't1', event: 'Notification', notificationType: 'permission_prompt' });
    // then
    expect(listener).toHaveBeenCalledWith(
      { tabId: 't1', dot: 'waiting', sessionAlive: true, exitCode: null, resumeFailed: false, sync: null },
      'working',
    );
  });

  test('a respawn after an exit revives the tab and drops the stale Stop', async () => {
    // given
    const { sessions, engine, emitted } = setup();
    sessions.emit('spawn', 't1', false);
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    sessions.emit('exit', 't1', 1);
    // when
    sessions.emit('spawn', 't1', true);
    engine.hook({ tabId: 't1', event: 'UserPromptSubmit', notificationType: null });
    await new Promise((resolve) => setTimeout(resolve, 10));
    // then
    expect(emitted.at(-1)).toEqual({
      tabId: 't1',
      dot: 'working',
      sessionAlive: true,
      exitCode: null,
      resumeFailed: false,
      sync: null,
    });
    expect(engine.statuses()).toEqual([
      { tabId: 't1', dot: 'working', sessionAlive: true, exitCode: null, resumeFailed: false, sync: null },
    ]);
  });

  test('a changed tab list keeps open tabs', () => {
    // given
    const { sessions, engine } = setup();
    sessions.emit('spawn', 't1', false);
    sessions.emit('spawn', 't2', true);
    // when
    sessions.emit('changed', [cardTab]);
    // then
    expect(engine.statuses().map((s) => s.tabId)).toEqual(['t1']);
  });

  test('logs the card status, PR state, and failed checks on a Stop', async () => {
    // given
    const { sessions, engine, logger } = setup();
    sessions.emit('spawn', 't1', true);
    // when
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    // then
    await vi.waitFor(() => {
      expect(logger.info).toHaveBeenCalledWith('dot', 'changed', {
        tabId: 't1',
        from: 'working',
        to: 'ready',
        input: 'stop',
        cardStatus: 'In Review',
        prs: ['OPEN'],
        failedChecks: 0,
      });
    });
  });

  test.each([
    {
      name: 'card',
      scope: 'jira',
      operation: 'getCard',
      getCard: () => Promise.reject(new Error('fetching card: down')),
      prFor: undefined,
      error: 'fetching card: down',
    },
    {
      name: 'PR',
      scope: 'gh',
      operation: 'prFor',
      getCard: undefined,
      prFor: () => Promise.reject(new Error('listing PRs: down')),
      error: 'listing PRs: down',
    },
    {
      name: 'PR poll',
      scope: 'gh',
      operation: 'prFor',
      getCard: undefined,
      prFor: () => Promise.resolve({ data: openPr, error: 'listing PRs: down', fetchedAt: null }),
      error: 'listing PRs: down',
    },
  ])('logs a failed $name fetch at warn', async ({ scope, operation, getCard, prFor, error }) => {
    // given
    const { sessions, engine, logger } = setup({ getCard, prFor });
    sessions.emit('spawn', 't1', true);
    // when
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    // then
    await vi.waitFor(() => {
      expect(logger.warn).toHaveBeenCalledWith(scope, 'failed', { operation, error });
    });
  });

  test('logs a failed resume at warn', () => {
    // given
    vi.useFakeTimers();
    const { sessions, logger } = setup();
    sessions.emit('spawn', 't1', false, true);
    vi.advanceTimersByTime(10);
    // when
    sessions.emit('exit', 't1', 1);
    // then
    expect(logger.warn).toHaveBeenCalledWith('session', 'resume failed', { tabId: 't1', code: 1 });
  });

  test('logs an exit that moves a working tab to idle', () => {
    // given
    const { sessions, logger } = setup();
    sessions.emit('spawn', 't1', true);
    // when
    sessions.emit('exit', 't1', 2);
    // then
    expect(logger.info).toHaveBeenCalledWith('dot', 'changed', {
      tabId: 't1',
      from: 'working',
      to: 'idle',
      input: 'exit',
    });
  });

  test('logs a respawn that changes the dot', () => {
    // given
    const { sessions, logger } = setup();
    sessions.emit('spawn', 't1', false);
    // when
    sessions.emit('spawn', 't1', true);
    // then
    expect(logger.info).toHaveBeenCalledWith('dot', 'changed', {
      tabId: 't1',
      from: 'idle',
      to: 'working',
      input: 'spawn',
    });
  });

  test('logs nothing when the dot stays the same', () => {
    // given
    const { sessions, engine, logger } = setup();
    sessions.emit('spawn', 't1', true);
    // when
    engine.hook({ tabId: 't1', event: 'UserPromptSubmit', notificationType: null });
    // then
    expect(logger.info).not.toHaveBeenCalled();
  });

  test('a burst of Stop events starts one card lookup', async () => {
    // given
    const deferred = deferredCard();
    const { sessions, engine, getCard, prFor } = setup({ getCard: deferred.getCard });
    sessions.emit('spawn', 't1', true);

    // when
    for (let i = 0; i < 5; i++) {
      engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    }
    const busy = engine.lookingUp('t1');
    deferred.release();
    await vi.waitFor(() => {
      expect(engine.lookingUp('t1')).toBe(false);
    });

    // then
    expect(busy).toBe(true);
    expect(getCard).toHaveBeenCalledOnce();
    expect(prFor).toHaveBeenCalledOnce();
  });

  test.each([
    { name: 'a card tab', tab: cardTab },
    { name: 'a planner tab', tab: plannerTab },
  ])('lookingUp is true the moment a Stop for $name is handled', async ({ tab }) => {
    // given
    const { sessions, engine } = setup({ tab });
    sessions.emit('spawn', 't1', true);

    // when
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });

    // then
    expect(engine.lookingUp('t1')).toBe(true);
    await vi.waitFor(() => {
      expect(engine.lookingUp('t1')).toBe(false);
    });
  });

  test('an interrupt during a card lookup starts no second lookup', () => {
    // given
    const deferred = deferredCard();
    const { sessions, engine, getCard } = setup({ getCard: deferred.getCard });
    sessions.emit('spawn', 't1', true);
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });

    // when
    sessions.emit('interrupt', 't1');

    // then
    expect(getCard).toHaveBeenCalledOnce();
  });

  test('lookingUp is false for an unknown tab', () => {
    // given
    const { engine } = setup();

    // when
    const busy = engine.lookingUp('nope');

    // then
    expect(busy).toBe(false);
  });

  test('a Stop after a new prompt during a lookup is held until the first lookup ends', () => {
    // given
    const deferred = deferredCard();
    const { sessions, engine, getCard } = setup({ getCard: deferred.getCard });
    sessions.emit('spawn', 't1', true);
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    engine.hook({ tabId: 't1', event: 'UserPromptSubmit', notificationType: null });

    // when
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });

    // then
    expect(engine.lookingUp('t1')).toBe(false);
    expect(getCard).toHaveBeenCalledOnce();
  });

  test('a held Stop runs one more lookup once the first ends', async () => {
    // given
    const deferred = deferredCard();
    const { sessions, engine, getCard } = setup({ getCard: deferred.getCard });
    sessions.emit('spawn', 't1', true);
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    engine.hook({ tabId: 't1', event: 'UserPromptSubmit', notificationType: null });
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });

    // when
    deferred.release();
    await vi.waitFor(() => {
      expect(getCard).toHaveBeenCalledTimes(2);
    });
    deferred.release();
    await vi.waitFor(() => {
      expect(engine.statuses()[0]?.dot).toBe('ready');
    });

    // then
    expect(getCard).toHaveBeenCalledTimes(2);
    expect(engine.lookingUp('t1')).toBe(false);
  });

  test('a prompt after a Stop held during a lookup cancels the extra lookup', async () => {
    // given
    const deferred = deferredCard();
    const { sessions, engine, getCard } = setup({ getCard: deferred.getCard });
    sessions.emit('spawn', 't1', true);
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    engine.hook({ tabId: 't1', event: 'UserPromptSubmit', notificationType: null });
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });

    // when
    engine.hook({ tabId: 't1', event: 'UserPromptSubmit', notificationType: null });
    deferred.release();
    await new Promise((resolve) => setTimeout(resolve, 10));

    // then
    expect(getCard).toHaveBeenCalledOnce();
    expect(engine.statuses()[0]?.dot).toBe('working');
  });

  test('a failed card lookup releases the guard', async () => {
    // given
    const { sessions, engine, getCard } = setup({ getCard: () => Promise.reject(new Error('reading card: 503')) });
    sessions.emit('spawn', 't1', true);
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    await vi.waitFor(() => {
      expect(engine.lookingUp('t1')).toBe(false);
    });

    // when
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });

    // then
    expect(getCard).toHaveBeenCalledTimes(2);
  });

  test('a respawn during a lookup starts the tab unlocked', () => {
    // given
    const deferred = deferredCard();
    const { sessions, engine, getCard } = setup({ getCard: deferred.getCard });
    sessions.emit('spawn', 't1', true);
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });

    // when
    sessions.emit('spawn', 't1', true);
    const busy = engine.lookingUp('t1');
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });

    // then
    expect(busy).toBe(false);
    expect(getCard).toHaveBeenCalledTimes(2);
  });

  test('the wait limit firing during a lookup starts no second lookup while the first runs', () => {
    // given
    vi.useFakeTimers();
    const deferred = deferredCard();
    const { sessions, engine, getCard } = setup({ getCard: deferred.getCard });
    sessions.emit('spawn', 't1', true);
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null, backgroundTasks: ['shell'] });

    // when
    vi.advanceTimersByTime(WAIT_LIMIT_MS);

    // then
    expect(getCard).toHaveBeenCalledOnce();
  });

  test('the wait limit firing during a lookup looks up once more when the first ends', async () => {
    // given
    vi.useFakeTimers();
    const deferred = deferredCard();
    const { sessions, engine, getCard } = setup({ getCard: deferred.getCard });
    sessions.emit('spawn', 't1', true);
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null, backgroundTasks: ['shell'] });
    vi.advanceTimersByTime(WAIT_LIMIT_MS);

    // when
    deferred.release();
    await vi.waitFor(() => {
      expect(getCard).toHaveBeenCalledTimes(2);
    });

    // then
    expect(getCard).toHaveBeenCalledTimes(2);
  });

  test('a respawn after a held Stop cancels the extra lookup', async () => {
    // given
    const deferred = deferredCard();
    const { sessions, engine, getCard } = setup({ getCard: deferred.getCard });
    sessions.emit('spawn', 't1', true);
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });
    engine.hook({ tabId: 't1', event: 'UserPromptSubmit', notificationType: null });
    engine.hook({ tabId: 't1', event: 'Stop', notificationType: null });

    // when
    sessions.emit('spawn', 't1', true);
    deferred.release();
    await new Promise((resolve) => setTimeout(resolve, 10));

    // then
    expect(getCard).toHaveBeenCalledOnce();
    expect(engine.statuses()[0]?.dot).toBe('working');
  });
});
