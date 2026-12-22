import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { ListKind } from '@shared/types/sessionList/listKind';
import type { ListedSession } from '@shared/types/sessionList/listedSession';
import type { TabState } from '@shared/types/tabs/tabState';
import { ListedSessions } from './ListedSessions';
import { EMPTY_LIST, loadSessionList, type SessionListFile } from './sessionListFile';

type Next = { sessionId: string; name: string; resume: boolean; prompt: string | null };

const DAY = 24 * 60 * 60 * 1000;

function listedTab(tabId: string, kind: ListKind, next: Next): TabState {
  return {
    id: tabId,
    projectKey: 'DIG',
    kind,
    cardKey: null,
    sessionId: next.sessionId,
    name: next.name,
    worktreePath: null,
    worktreePaths: [],
  };
}

function session(id: string, tabId: string | null, startedAt: number, closedAt: number | null = null): ListedSession {
  return { sessionId: id, name: `Beta: ${id}`, startedAt, tabId, closedAt };
}

function setup(dir: string, initial: SessionListFile = EMPTY_LIST, keepMs: number | null = null) {
  let n = 0;
  let clock = 10 * DAY;
  const openListed = vi.fn((_projectKey: string, tabId: string, kind: ListKind, next: Next) =>
    Promise.resolve(listedTab(tabId, kind, next)),
  );
  const ready = vi.fn((s: { sessionId: string; name: string }, ask: string | null) =>
    Promise.resolve(`/beta ${s.name}${ask ?? ''}`),
  );
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const list = new ListedSessions({
    kind: 'beta',
    file: 'beta.json',
    label: 'vibe',
    name: (text) => `Beta: ${text}`,
    ready,
    keepMs,
    sessions: { openListed },
    dir,
    initial,
    uuid: () => `uuid-${String(++n)}`,
    now: () => clock,
    logger,
  });
  const tick = (ms: number) => {
    clock += ms;
  };
  return { list, openListed, ready, tick, logger };
}

describe('ListedSessions', () => {
  let dir = '';

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'maple-listed-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test('start opens the session in its own tab with the ready prompt and records it first', async () => {
    // given
    const old = session('old', 'old-tab', 1);
    const { list, openListed, ready } = setup(dir, { ...EMPTY_LIST, current: 'old', sessions: [old] });
    // when
    const tab = await list.start('DIG', 'fix the tab bar', 'Ask');
    // then
    expect(ready).toHaveBeenCalledWith({ sessionId: 'uuid-2', name: 'Beta: fix the tab bar' }, 'Ask');
    expect(openListed).toHaveBeenCalledWith('DIG', 'uuid-1', 'beta', {
      sessionId: 'uuid-2',
      name: 'Beta: fix the tab bar',
      resume: false,
      prompt: '/beta Beta: fix the tab barAsk',
    });
    expect(tab.id).toBe('uuid-1');
    const saved = await loadSessionList('beta.json', dir);
    expect(saved.current).toBe('uuid-2');
    expect(saved.sessions.map((s) => [s.sessionId, s.tabId])).toEqual([
      ['uuid-2', 'uuid-1'],
      ['old', 'old-tab'],
    ]);
  });

  test('two starts give two tabs so both sessions run at once', async () => {
    // given
    const { list } = setup(dir);
    // when
    const first = await list.start('DIG', 'first');
    const second = await list.start('DIG', 'second');
    // then
    expect(first.id).not.toBe(second.id);
    expect(list.list().sessions.every((s) => s.tabId !== null)).toBe(true);
  });

  test('two starts at once both end up in the saved file', async () => {
    // given
    const { list } = setup(dir);
    // when
    await Promise.all([list.start('DIG', 'first'), list.start('DIG', 'second')]);
    // then
    const saved = await loadSessionList('beta.json', dir);
    expect(saved.sessions.map((s) => s.name).toSorted()).toEqual(['Beta: first', 'Beta: second']);
    expect(list.list().sessions).toHaveLength(2);
  });

  test('resume of an open session reuses its tab and marks it current', async () => {
    // given
    const sessions = [session('b', 'tab-b', 2), session('a', 'tab-a', 1)];
    const { list, openListed, ready } = setup(dir, { ...EMPTY_LIST, current: 'b', sessions });
    // when
    await list.resume('DIG', 'a');
    // then
    expect(ready).toHaveBeenCalledWith(expect.objectContaining({ sessionId: 'a', name: 'Beta: a' }), null);
    expect(openListed).toHaveBeenCalledWith('DIG', 'tab-a', 'beta', {
      sessionId: 'a',
      name: 'Beta: a',
      resume: true,
      prompt: null,
    });
    expect((await loadSessionList('beta.json', dir)).current).toBe('a');
  });

  test('resume of a closed session opens it in a new tab', async () => {
    // given
    const { list, openListed } = setup(dir, { ...EMPTY_LIST, sessions: [session('a', null, 1, 5)] });
    // when
    await list.resume('DIG', 'a');
    // then
    expect(openListed.mock.calls[0][1]).toBe('uuid-1');
    expect(list.list().sessions[0]).toEqual({ ...session('a', 'uuid-1', 1), closedAt: null });
  });

  test('resume of an unknown session throws', async () => {
    // given
    const { list, openListed } = setup(dir);
    // when
    const resume = list.resume('DIG', 'nope');
    // then
    await expect(resume).rejects.toThrow('resuming vibe session: nope is not a vibe session');
    expect(openListed).not.toHaveBeenCalled();
  });

  test('open reopens every open session and returns the current one', async () => {
    // given
    const sessions = [session('c', null, 3, 9), session('b', 'tab-b', 2), session('a', 'tab-a', 1)];
    const { list, openListed } = setup(dir, { ...EMPTY_LIST, current: 'a', sessions });
    // when
    const tab = await list.open('HALO');
    // then
    expect(openListed.mock.calls.map((c) => c[1])).toEqual(['tab-b', 'tab-a']);
    expect(tab?.id).toBe('tab-a');
  });

  test('open skips and logs a session that fails to reopen', async () => {
    // given
    const sessions = [session('b', 'tab-b', 2), session('a', 'tab-a', 1)];
    const { list, openListed, logger } = setup(dir, { ...EMPTY_LIST, current: 'a', sessions });
    openListed.mockRejectedValueOnce(new Error('starting session: spawn failed'));
    // when
    const tab = await list.open('DIG');
    // then
    expect(tab?.id).toBe('tab-a');
    expect(logger.warn).toHaveBeenCalledWith('session', 'failed', {
      operation: 'reopening vibe session',
      sessionId: 'b',
      error: 'starting session: spawn failed',
    });
  });

  test('open with no open session returns null and starts nothing', async () => {
    // given
    const { list, openListed } = setup(dir, { ...EMPTY_LIST, sessions: [session('a', null, 1, 2)] });
    // when
    const tab = await list.open('DIG');
    // then
    expect(tab).toBeNull();
    expect(openListed).not.toHaveBeenCalled();
  });

  test('closed marks the session of that tab closed and ignores other tabs', async () => {
    // given
    const { list } = setup(dir, { ...EMPTY_LIST, sessions: [session('a', 'tab-a', 1)] });
    // when
    await list.closed('card-tab');
    await list.closed('tab-a');
    // then
    expect((await loadSessionList('beta.json', dir)).sessions[0]).toEqual(session('a', null, 1, 10 * DAY));
  });

  test('closed while its start is still saving still marks the session closed', async () => {
    // given
    let launched: (tab: TabState) => void = () => undefined;
    const { list, openListed } = setup(dir);
    openListed.mockImplementationOnce(
      () =>
        new Promise<TabState>((resolve) => {
          launched = resolve;
        }),
    );
    const start = list.start('DIG', 'x');
    await vi.waitFor(() => {
      expect(openListed).toHaveBeenCalled();
    });
    // when
    launched(listedTab('uuid-1', 'beta', { sessionId: 'uuid-2', name: 'Beta: x', resume: false, prompt: null }));
    await Promise.resolve();
    await Promise.resolve();
    await Promise.all([start, list.closed('uuid-1')]);
    // then
    const saved = await loadSessionList('beta.json', dir);
    expect(saved.sessions.map((s) => [s.sessionId, s.tabId, s.closedAt])).toEqual([['uuid-2', null, 10 * DAY]]);
  });

  test('a keep window hides and drops sessions closed before it', async () => {
    // given
    const sessions = [session('new', null, 3, 9 * DAY), session('old', null, 1, 2 * DAY), session('a', 'tab', 0)];
    const { list } = setup(dir, { ...EMPTY_LIST, sessions }, 7 * DAY);
    // when
    await list.closed('tab');
    // then
    expect(list.list().sessions.map((s) => s.sessionId)).toEqual(['new', 'a']);
    expect((await loadSessionList('beta.json', dir)).sessions.map((s) => s.sessionId)).toEqual(['new', 'a']);
  });

  test('start that fails to launch leaves the file unchanged', async () => {
    // given
    const old = session('old', 'tab', 1);
    const { list, openListed } = setup(dir, { ...EMPTY_LIST, current: 'old', sessions: [old] });
    openListed.mockRejectedValueOnce(new Error('starting session: spawn failed'));
    // when
    const start = list.start('DIG', 'x');
    // then
    await expect(start).rejects.toThrow('starting session: spawn failed');
    expect(await loadSessionList('beta.json', dir)).toEqual(EMPTY_LIST);
    expect(list.list()).toEqual({ current: 'old', sessions: [old] });
  });

  test('resume that fails to launch leaves the file unchanged', async () => {
    // given
    const closed = session('a', null, 1, 5);
    const { list, openListed } = setup(dir, { ...EMPTY_LIST, sessions: [closed] });
    openListed.mockRejectedValueOnce(new Error('starting session: spawn failed'));
    // when
    const resume = list.resume('DIG', 'a');
    // then
    await expect(resume).rejects.toThrow('starting session: spawn failed');
    expect(await loadSessionList('beta.json', dir)).toEqual(EMPTY_LIST);
    expect(list.list()).toEqual({ current: null, sessions: [closed] });
  });
});
