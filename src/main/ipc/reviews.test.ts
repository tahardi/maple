import { EventEmitter } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { SessionManager } from '@main/sessions/SessionManager';
import type { StartQueue } from '@main/sessions/StartQueue';
import type { StatusEngine } from '@main/sessions/StatusEngine';
import type { Terminals } from '@main/sessions/Terminals';
import type { TabState } from '@shared/types/tabs/tabState';
import { LocalRunner } from '@main/remote/localRunner';
import type { Runner } from '@main/remote/runner';
import { registerReviews } from './reviews';
import type { IpcDeps as ListsDeps } from './index';

type Handler = (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown;

const { handle, pollReviewDrafts } = vi.hoisted(() => ({
  handle: vi.fn<(channel: string, handler: Handler) => void>(),
  pollReviewDrafts: vi.fn<(runner: unknown, dir: string, cb: () => void) => () => void>(() => vi.fn()),
}));

vi.mock('electron', () => ({ ipcMain: { handle } }));
vi.mock('@main/review/drafts/pollReviewDrafts', () => ({ pollReviewDrafts }));

const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

const sendToWindow = vi.fn();
const win = { isDestroyed: () => false, webContents: { send: sendToWindow } } as unknown as BrowserWindow;

const tabs: Record<string, Pick<TabState, 'cardKey'>> = { card: { cardKey: 'MPL-1' }, planner: { cardKey: null } };

const drafts = {
  version: 1,
  card: 'MPL-1',
  headSha: 'a'.repeat(40),
  summary: 'Looks close.',
  comments: [{ id: 'c1', path: 'src/a.ts', line: 3, body: 'Check it.', kind: 'review', severity: null }],
};

function register(reviewsDir: string, runner: Runner = new LocalRunner()) {
  registerReviews(
    {
      window: () => win,
      worktreeFor: () => null,
      project: () => Promise.resolve(null),
      sessions: {
        get: (tabId: string) => (tabId in tabs ? tabs[tabId] : null),
      } as unknown as SessionManager,
      terminals: {} as Terminals,
      status: { statuses: () => [] } as unknown as StatusEngine,
      setActiveTab: () => undefined,
      warnings: () => [],
      xenaStatus: () => null,
      notificationsChoice: () => null,
      setNotifications: () => Promise.resolve(),
      setZoom: () => Promise.resolve(),
      configLoaded: () => Promise.resolve(),
      setLastProject: () => Promise.resolve(),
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
      dictation: {} as never,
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
      reviewsDir,
      runner,
      home: '/home/dev',
    },
    logger,
  );
  return (channel: string, ...args: unknown[]): unknown => {
    const call = handle.mock.calls.find(([name]) => name === channel);
    if (!call) {
      throw new Error(`reviews handler: ${channel} is not registered`);
    }
    return call[1]({} as IpcMainInvokeEvent, ...args);
  };
}

describe('registerReviews', () => {
  let dir = '';

  beforeEach(async () => {
    vi.clearAllMocks();
    dir = await mkdtemp(join(tmpdir(), 'maple-reviews-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test('reviews:drafts reads the tab card review drafts from the reviews dir', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify(drafts));
    const invoke = register(dir);
    // when
    const got = await invoke('reviews:drafts', 'card');
    // then
    expect(got).toEqual({ data: drafts, error: null, fetchedAt: expect.any(String) as string });
  });

  test('reviews:drafts returns the error text for a bad drafts file', async () => {
    // given
    await writeFile(join(dir, 'MPL-1.json'), JSON.stringify({ ...drafts, version: 2 }));
    const invoke = register(dir);
    // when
    const got = await invoke('reviews:drafts', 'card');
    // then
    const error = 'reading review drafts: MPL-1.json is from a newer Maple';
    expect(got).toEqual({ data: null, error, fetchedAt: null });
    expect(logger.warn).toHaveBeenCalledWith('reviews', 'failed', {
      operation: 'reviews:drafts',
      tabId: 'card',
      error,
    });
  });

  test('reviews:drafts returns no data for a planner tab', async () => {
    // given
    const invoke = register(dir);
    // when
    const got = await invoke('reviews:drafts', 'planner');
    // then
    expect(got).toEqual({ data: null, error: null, fetchedAt: null });
  });

  test('refreshes the tab when the review drafts poll fires', () => {
    // given
    const runner = new LocalRunner();
    register(dir, runner);
    // when
    pollReviewDrafts.mock.calls[0][2]();
    // then
    expect(pollReviewDrafts).toHaveBeenCalledWith(runner, dir, expect.any(Function));
    expect(sendToWindow).toHaveBeenCalledWith('reviews:changed');
  });

  test('a review drafts poll that cannot start logs a warning', () => {
    // given
    pollReviewDrafts.mockImplementationOnce(() => {
      throw new Error('ENOENT: no such file or directory');
    });
    // when
    register(dir);
    // then
    expect(logger.warn).toHaveBeenCalledWith('reviews', 'failed', {
      operation: 'pollReviewDrafts',
      args: [dir],
      error: 'ENOENT: no such file or directory',
    });
  });
});
