import { describe, expect, test, vi } from 'vitest';
import type { MapleConfig } from '@shared/types/config/mapleConfig';
import type { ExecResult } from '@main/remote/runner';
import { fakeRunner } from '@main/testing/fakeRunner';
import { betaReady } from './betaReady';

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

function setup(exec?: (cmd: string[]) => Promise<ExecResult>) {
  const run = vi.fn(
    exec ??
      ((cmd: string[]) =>
        Promise.resolve({ stdout: '', stderr: '', code: cmd[0] === 'test' ? 1 : cmd.includes('rev-parse') ? 1 : 0 })),
  );
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const ready = betaReady({ runner: fakeRunner({ exec: run }), config: () => config, home: '/home/dev', logger });
  return { ready, run, logger };
}

describe('betaReady', () => {
  test('creates missing beta worktrees and returns the beta prompt', async () => {
    // given
    const { ready, run } = setup();
    // when
    const prompt = await ready('Beta: fix the tab bar', null);
    // then
    const adds = run.mock.calls.map(([cmd]) => cmd).filter((cmd) => cmd.includes('worktree'));
    expect(adds).toEqual([
      expect.arrayContaining(['-C', '/home/dev/Documents/code/maple', '-b', 'beta', MAPLE, 'origin/beta']),
      expect.arrayContaining(['-C', '/home/dev/Documents/code/dotclaude', '-b', 'beta', DOTCLAUDE, 'origin/beta']),
    ]);
    expect(prompt).toBe(`/beta ${MAPLE} ${DOTCLAUDE} Beta: fix the tab bar`);
  });

  test('passes an ask on to the beta prompt', async () => {
    // given
    const { ready } = setup();
    // when
    const prompt = await ready('Beta: Merge main', 'Merge main into beta.');
    // then
    expect(prompt).toBe(`/beta ${MAPLE} ${DOTCLAUDE} Beta: Merge main\n\nAsk: Merge main into beta.`);
  });

  test('passes a worktree failure to the prompt', async () => {
    // given
    const exec = (cmd: string[]) => {
      if (cmd[0] === 'test') {
        return cmd[2] === MAPLE
          ? Promise.reject(new Error('running command: timing out'))
          : Promise.resolve({ stdout: '', stderr: '', code: 0 });
      }
      return Promise.resolve({ stdout: '', stderr: '', code: 0 });
    };
    const { ready, logger } = setup(exec);
    // when
    const prompt = await ready('Beta: x', null);
    // then
    const failure = `${MAPLE}: creating worktree: checking ${MAPLE}: running command: timing out`;
    expect(prompt).toBe(`/beta ${MAPLE} ${DOTCLAUDE} Beta: x\n\nMaple could not create these worktrees:\n- ${failure}`);
    expect(logger.warn).toHaveBeenCalledWith('worktree', 'failed', expect.objectContaining({ path: MAPLE }));
  });
});
