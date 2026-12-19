import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { MapleConfig } from '@shared/types/config/mapleConfig';
import type { TabState } from '@shared/types/tabs/tabState';
import type { ExecResult } from '@main/remote/runner';
import { fakeRunner } from '@main/testing/fakeRunner';
import { BetaSessions } from './BetaSessions';
import { loadBeta, type BetaFile } from './betaFile';

const config: MapleConfig = {
  worktreesDir: '/home/dev/Documents/code/wts',
  vaultDir: null,
  notifications: true,
  backgroundWaitMinutes: 15,
  eventKeepDays: 365,
  eventMaxMegabytes: 200,
  stateBackups: 3,
  startAtOnce: 4,
  startGapSeconds: 90,
  maxWorking: 8,
  maxLoadPerCore: 0.8,
  minFreeMegabytes: 2048,
  projects: [],
  actions: [],
  remote: null,
};

const MAPLE = '/home/dev/Documents/code/wts/maple-beta-work';
const DOTCLAUDE = '/home/dev/Documents/code/wts/dotclaude-beta';

const empty: BetaFile = { version: 1, tabId: null, current: null, sessions: [] };

type Next = { sessionId: string; name: string; resume: boolean; prompt: string | null };

function betaTab(tabId: string, next: Next): TabState {
  return {
    id: tabId,
    projectKey: 'DIG',
    kind: 'beta',
    cardKey: null,
    sessionId: next.sessionId,
    name: next.name,
    worktreePath: null,
    worktreePaths: [],
  };
}

function setup(dir: string, initial: BetaFile = empty, exec?: (cmd: string[]) => Promise<ExecResult>) {
  let n = 0;
  const switchBeta = vi.fn((_projectKey: string, tabId: string, next: Next) => Promise.resolve(betaTab(tabId, next)));
  const run = vi.fn(
    exec ??
      ((cmd: string[]) =>
        Promise.resolve({ stdout: '', stderr: '', code: cmd[0] === 'test' ? 1 : cmd.includes('rev-parse') ? 1 : 0 })),
  );
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const beta = new BetaSessions({
    sessions: { switchBeta },
    runner: fakeRunner({ exec: run }),
    config: () => config,
    home: '/home/dev',
    dir,
    initial,
    uuid: () => `uuid-${String(++n)}`,
    now: () => 1000 + n,
    logger,
  });
  return { beta, switchBeta, run, logger };
}

describe('BetaSessions', () => {
  let dir = '';

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'maple-beta-sessions-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test('start creates missing beta worktrees, records the session first in the list, and starts it named with the beta prompt', async () => {
    // given
    const old = { sessionId: 'old', name: 'Beta: old', startedAt: 1 };
    const { beta, switchBeta, run } = setup(dir, { ...empty, tabId: 'tab', current: 'old', sessions: [old] });
    // when
    const tab = await beta.start('DIG', 'fix the tab bar');
    // then
    const adds = run.mock.calls.map(([cmd]) => cmd).filter((cmd) => cmd.includes('worktree'));
    expect(adds).toEqual([
      expect.arrayContaining(['-C', '/home/dev/Documents/code/maple', '-b', 'beta', MAPLE, 'origin/beta']),
      expect.arrayContaining(['-C', '/home/dev/Documents/code/dotclaude', '-b', 'beta', DOTCLAUDE, 'origin/beta']),
    ]);
    const name = 'Beta: fix the tab bar';
    expect(switchBeta).toHaveBeenCalledWith('DIG', 'tab', {
      sessionId: 'uuid-1',
      name,
      resume: false,
      prompt: `/beta ${MAPLE} ${DOTCLAUDE} ${name}`,
    });
    expect(tab.sessionId).toBe('uuid-1');
    const saved = await loadBeta(dir);
    expect(saved.current).toBe('uuid-1');
    expect(saved.sessions.map((s) => s.sessionId)).toEqual(['uuid-1', 'old']);
    expect(beta.list().sessions[0]).toEqual({ sessionId: 'uuid-1', name, startedAt: 1001 });
  });

  test('start passes an ask on to the beta prompt', async () => {
    // given
    const { beta, switchBeta } = setup(dir, empty);
    // when
    await beta.start('DIG', 'Merge main', 'Merge main into beta.');
    // then
    expect(switchBeta).toHaveBeenCalledWith(
      'DIG',
      expect.any(String),
      expect.objectContaining({
        prompt: `/beta ${MAPLE} ${DOTCLAUDE} Beta: Merge main\n\nAsk: Merge main into beta.`,
      }),
    );
  });

  test('start keeps the tab id from beta.json so tmux reattaches after a relaunch', async () => {
    // given
    const { beta, switchBeta } = setup(dir, { ...empty, tabId: 'saved-tab' });
    // when
    await beta.start('DIG', 'x');
    // then
    expect(switchBeta.mock.calls[0][1]).toBe('saved-tab');
    expect((await loadBeta(dir)).tabId).toBe('saved-tab');
  });

  test('start passes a worktree failure to the prompt and still starts', async () => {
    // given
    const exec = (cmd: string[]) => {
      if (cmd[0] === 'test') {
        return cmd[2] === MAPLE
          ? Promise.reject(new Error('running command: timing out'))
          : Promise.resolve({ stdout: '', stderr: '', code: 0 });
      }
      return Promise.resolve({ stdout: '', stderr: '', code: 0 });
    };
    const { beta, switchBeta, logger } = setup(dir, empty, exec);
    // when
    await beta.start('DIG', 'x');
    // then
    const failure = `${MAPLE}: creating worktree: checking ${MAPLE}: running command: timing out`;
    expect(switchBeta.mock.calls[0][2].prompt).toBe(
      `/beta ${MAPLE} ${DOTCLAUDE} Beta: x\n\nMaple could not create these worktrees:\n- ${failure}`,
    );
    expect(logger.warn).toHaveBeenCalledWith('worktree', 'failed', expect.objectContaining({ path: MAPLE }));
  });

  test('resume marks the session current and resumes it', async () => {
    // given
    const sessions = [
      { sessionId: 'b', name: 'Beta: b', startedAt: 2 },
      { sessionId: 'a', name: 'Beta: a', startedAt: 1 },
    ];
    const { beta, switchBeta, run } = setup(dir, { ...empty, tabId: 'tab', current: 'b', sessions });
    // when
    await beta.resume('DIG', 'a');
    // then
    const adds = run.mock.calls.map(([cmd]) => cmd).filter((cmd) => cmd.includes('worktree'));
    expect(adds).toEqual([
      expect.arrayContaining([MAPLE, 'origin/beta']),
      expect.arrayContaining([DOTCLAUDE, 'origin/beta']),
    ]);
    expect(Math.max(...run.mock.invocationCallOrder)).toBeLessThan(switchBeta.mock.invocationCallOrder[0]);
    expect(switchBeta).toHaveBeenCalledWith('DIG', 'tab', {
      sessionId: 'a',
      name: 'Beta: a',
      resume: true,
      prompt: null,
    });
    expect(beta.list().current).toBe('a');
    expect((await loadBeta(dir)).current).toBe('a');
  });

  test('resume of an unknown session throws resuming beta session', async () => {
    // given
    const { beta, switchBeta } = setup(dir);
    // when
    const resume = beta.resume('DIG', 'nope');
    // then
    await expect(resume).rejects.toThrow('resuming beta session: nope is not a Beta session');
    expect(switchBeta).not.toHaveBeenCalled();
  });

  test('open with no current session returns null and starts nothing', async () => {
    // given
    const { beta, switchBeta } = setup(dir);
    // when
    const tab = await beta.open('DIG');
    // then
    expect(tab).toBeNull();
    expect(switchBeta).not.toHaveBeenCalled();
  });

  test('open resumes the current session', async () => {
    // given
    const sessions = [{ sessionId: 'a', name: 'Beta: a', startedAt: 1 }];
    const { beta, switchBeta } = setup(dir, { ...empty, tabId: 'tab', current: 'a', sessions });
    // when
    const tab = await beta.open('HALO');
    // then
    expect(switchBeta).toHaveBeenCalledWith('HALO', 'tab', {
      sessionId: 'a',
      name: 'Beta: a',
      resume: true,
      prompt: null,
    });
    expect(tab?.sessionId).toBe('a');
  });

  test('list returns the current session and the sessions newest first', async () => {
    // given
    const { beta } = setup(dir);
    await beta.start('DIG', 'first');
    await beta.start('DIG', 'second');
    // when
    const list = beta.list();
    // then
    expect(list.current).toBe('uuid-3');
    expect(list.sessions.map((s) => s.name)).toEqual(['Beta: second', 'Beta: first']);
  });

  test('start that fails to launch leaves beta.json unchanged', async () => {
    // given
    const old = { sessionId: 'old', name: 'Beta: old', startedAt: 1 };
    const initial: BetaFile = { ...empty, tabId: 'tab', current: 'old', sessions: [old] };
    const { beta, switchBeta } = setup(dir, initial);
    switchBeta.mockRejectedValueOnce(new Error('starting session: spawn failed'));
    // when
    const start = beta.start('DIG', 'x');
    // then
    await expect(start).rejects.toThrow('starting session: spawn failed');
    expect(await loadBeta(dir)).toEqual(empty);
    expect(beta.list()).toEqual({ current: 'old', sessions: [old] });
  });
});
