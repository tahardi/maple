import { EventEmitter } from 'node:events';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Fetched } from '@shared/types/app/fetched';
import type { PrInfo } from '@shared/types/github/prInfo';
import type { Dot } from '@shared/types/tabs/dot';
import type { TabState } from '@shared/types/tabs/tabState';
import type { TabStatus } from '@shared/types/tabs/tabStatus';
import type { Runner } from '@main/remote/runner';
import type { SessionManager } from '@main/sessions/SessionManager';
import type { StatusEngine } from '@main/sessions/StatusEngine';
import { cleanupWorktree } from './cleanupWorktree';
import { LOOKUP_TIMEOUT_MS, POLL_MS, WorktreeCleanup } from './WorktreeCleanup';

vi.mock('./cleanupWorktree', () => ({ cleanupWorktree: vi.fn() }));

const cleanup = vi.mocked(cleanupWorktree);

const cardTab: TabState = {
  id: 't1',
  projectKey: 'DIG',
  kind: 'card',
  cardKey: 'DIG-44',
  sessionId: 's-t1',
  worktreePath: '/wts/dig-44',
  worktreePaths: ['/wts/dig-44', '/wts/other-dig-44'],
};

const pr = (state: PrInfo['state'], headSha = 'a'.repeat(40)): PrInfo => ({
  number: 3,
  url: 'https://github.com/o/r/pull/3',
  title: 'PR',
  state,
  deviations: null,
  needsTaylor: null,
  cardImpacts: null,
  body: '',
  headSha,
  mergeable: 'MERGEABLE',
  checks: { passed: 2, failed: 0, pending: 0, total: 2, runs: [] },
});

const fetched = (data: PrInfo | null): Fetched<PrInfo> => ({
  data,
  error: null,
  fetchedAt: '2026-12-13T00:00:00.000Z',
});

const status = (tabId: string, dot: Dot): TabStatus => ({
  tabId,
  dot,
  sessionAlive: true,
  exitCode: null,
  resumeFailed: false,
  sync: null,
});

type Lookup = (tabId: string, worktree: string) => Promise<Fetched<PrInfo>>;

function setup(dot: Dot = 'merged', prs: Record<string, PrInfo | null> = {}, override?: Lookup) {
  const tabs = [cardTab];
  const sessions = { list: vi.fn(() => tabs), get: vi.fn((id: string) => tabs.find((t) => t.id === id) ?? null) };
  const dots: Record<string, Dot> = { t1: dot };
  const engine = Object.assign(new EventEmitter(), {
    statuses: vi.fn(() => Object.entries(dots).map(([tabId, d]) => status(tabId, d))),
  });
  const lookup = vi.fn(
    override ??
      ((_tabId: string, worktree: string) => Promise.resolve(fetched(worktree in prs ? prs[worktree] : pr('MERGED')))),
  );
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const runner = {} as Runner;
  const wc = new WorktreeCleanup({
    sessions: sessions as unknown as SessionManager,
    status: engine as unknown as StatusEngine,
    pr: lookup,
    runner,
    logger,
  });
  const move = (to: Dot) => {
    const prev = dots.t1;
    dots.t1 = to;
    engine.emit('status', status('t1', to), prev);
  };
  return { wc, runner, logger, lookup, move };
}

describe('WorktreeCleanup', () => {
  beforeEach(() => {
    cleanup.mockReset();
    cleanup.mockResolvedValue({ kind: 'removed', branch: 'dig-44-feature' });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('cleans each worktree of a merged card whose PR merged or closed', async () => {
    // given
    const { wc, runner } = setup('merged', { '/wts/other-dig-44': pr('CLOSED', 'b'.repeat(40)) });

    // when
    await wc.check();

    // then
    expect(cleanup).toHaveBeenCalledTimes(2);
    expect(cleanup).toHaveBeenCalledWith(runner, '/wts/dig-44', 'a'.repeat(40));
    expect(cleanup).toHaveBeenCalledWith(runner, '/wts/other-dig-44', 'b'.repeat(40));
  });

  test.each([
    { case: 'dot is ready', dot: 'ready' as const, state: 'MERGED' as const },
    { case: 'dot is working', dot: 'working' as const, state: 'MERGED' as const },
    { case: 'dot is idle', dot: 'idle' as const, state: 'MERGED' as const },
    { case: 'PR is open', dot: 'merged' as const, state: 'OPEN' as const },
    { case: 'PR is missing', dot: 'merged' as const, state: null },
  ])('leaves the worktree alone when the $case', async ({ dot, state }) => {
    // given
    const found = state === null ? null : pr(state);
    const { wc } = setup(dot, { '/wts/dig-44': found, '/wts/other-dig-44': found });

    // when
    await wc.check();

    // then
    expect(cleanup).not.toHaveBeenCalled();
  });

  test('tries a worktree once per PR head', async () => {
    // given
    const prs: Record<string, PrInfo | null> = { '/wts/other-dig-44': null };
    const { wc } = setup('merged', prs);
    cleanup.mockResolvedValue({ kind: 'skipped', reason: 'uncommitted changes' });
    await wc.check();

    // when
    await wc.check();
    prs['/wts/dig-44'] = pr('MERGED', 'c'.repeat(40));
    await wc.check();

    // then
    expect(cleanup).toHaveBeenCalledTimes(2);
    expect(cleanup).toHaveBeenLastCalledWith(expect.anything(), '/wts/dig-44', 'c'.repeat(40));
  });

  test('checks when a tab moves to merged', async () => {
    // given
    const { move } = setup('ready', { '/wts/other-dig-44': null });

    // when
    move('merged');

    // then
    await vi.waitFor(() => {
      expect(cleanup).toHaveBeenCalledWith(expect.anything(), '/wts/dig-44', 'a'.repeat(40));
    });
  });

  test('logs a skipped worktree with its reason', async () => {
    // given
    const { wc, logger } = setup('merged', { '/wts/other-dig-44': null });
    cleanup.mockResolvedValue({ kind: 'skipped', reason: 'uncommitted changes' });

    // when
    await wc.check();

    // then
    expect(logger.warn).toHaveBeenCalledWith('worktree', 'leaving worktree /wts/dig-44: uncommitted changes');
  });

  test('logs a removed worktree and a failed removal', async () => {
    // given
    const { wc, logger } = setup();
    cleanup.mockResolvedValueOnce({ kind: 'removed', branch: 'dig-44-feature' });
    cleanup.mockRejectedValueOnce(new Error('removing worktree: running git worktree remove: busy'));

    // when
    await wc.check();

    // then
    expect(logger.info).toHaveBeenCalledWith('worktree', 'removed worktree /wts/dig-44 and branch dig-44-feature');
    expect(logger.error).toHaveBeenCalledWith(
      'worktree',
      'removing worktree /wts/other-dig-44: removing worktree: running git worktree remove: busy',
    );
  });

  test.each([
    { case: 'rejects', fail: () => Promise.reject(new Error('gh down')), error: 'gh down' },
    {
      case: 'returns an error',
      fail: () => Promise.resolve({ ...fetched(null), error: 'gh down' }),
      error: 'gh down',
    },
  ])('warns when the PR lookup $case and cleans on a later pass', async ({ fail, error }) => {
    // given
    let failing = true;
    const { wc, logger } = setup('merged', {}, (_tabId, worktree) =>
      failing ? fail() : Promise.resolve(fetched(worktree === '/wts/dig-44' ? pr('MERGED') : null)),
    );
    await wc.check();
    failing = false;

    // when
    await wc.check();

    // then
    expect(logger.warn).toHaveBeenCalledWith('worktree', 'looking up PR for /wts/dig-44: ' + error);
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  test('gives up on a PR lookup that never answers', async () => {
    // given
    vi.useFakeTimers();
    const { wc, logger } = setup('merged', {}, () => new Promise<Fetched<PrInfo>>(() => undefined));

    // when
    const done = wc.check();
    await vi.advanceTimersByTimeAsync(2 * LOOKUP_TIMEOUT_MS);
    await done;

    // then
    expect(logger.warn).toHaveBeenCalledWith(
      'worktree',
      `looking up PR for /wts/dig-44: timing out after ${String(LOOKUP_TIMEOUT_MS / 1000)}s`,
    );
    expect(cleanup).not.toHaveBeenCalled();
  });

  test('start checks at once, again every poll, and stops when told', async () => {
    // given
    vi.useFakeTimers();
    const { wc, lookup } = setup('merged', { '/wts/other-dig-44': null });
    cleanup.mockResolvedValue({ kind: 'skipped', reason: 'uncommitted changes' });

    // when
    const stop = wc.start();
    await vi.advanceTimersByTimeAsync(0);
    const first = lookup.mock.calls.length;
    await vi.advanceTimersByTimeAsync(POLL_MS);
    const second = lookup.mock.calls.length;
    stop();
    await vi.advanceTimersByTimeAsync(POLL_MS * 2);

    // then
    expect(first).toBe(2);
    expect(second).toBe(4);
    expect(lookup).toHaveBeenCalledTimes(4);
  });

  test('never runs two passes at once', async () => {
    // given
    const { wc } = setup('merged', { '/wts/other-dig-44': null });
    let release: () => void = () => undefined;
    cleanup.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = () => {
            resolve({ kind: 'removed', branch: 'dig-44-feature' });
          };
        }),
    );
    const first = wc.check();
    await vi.waitFor(() => {
      expect(cleanup).toHaveBeenCalledTimes(1);
    });

    // when
    await wc.check();
    release();
    await first;

    // then
    expect(cleanup).toHaveBeenCalledTimes(1);
  });
});
