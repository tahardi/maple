import { describe, expect, test, vi } from 'vitest';
import type { Runner } from '@main/app/preflight';
import type { InstructionsTarget } from '@shared/types/app/instructionsTarget';
import { betaTarget } from '@main/app/channel/channelTargets';
import { REOPEN_BETA_FLAG } from './reopenBeta';
import { restartIntoBeta } from './restartIntoBeta';

const SHA = 'd'.repeat(40);

function setup(over: { install?: () => Promise<void>; build?: () => Promise<void> } = {}) {
  const order: string[] = [];
  const run = vi.fn<Runner>((_cmd, args) => {
    order.push(`gh ${args[1]}`);
    return Promise.resolve({ code: 0, stdout: `${SHA}\n`, stderr: '' });
  });
  const installBeta = vi.fn((sha: string) => {
    order.push(`install ${sha}`);
    return (over.install ?? (() => Promise.resolve()))();
  });
  const target: InstructionsTarget = {
    readCommits: () => Promise.resolve({ instructions: null, main: null }),
    installBeta,
    restoreMain: () => Promise.resolve(),
  };
  const build = vi.fn(() => {
    order.push('build');
    return (over.build ?? (() => Promise.resolve()))();
  });
  const relaunch = vi.fn(() => {
    order.push('relaunch');
  });
  const deps = { run, target, worktreesDir: '~/Documents/code/wts', home: '/h', build, relaunch };
  return { deps, order, build, relaunch, installBeta };
}

describe('restartIntoBeta', () => {
  test('installs the dotclaude beta tip, builds beta, then relaunches into it', async () => {
    // given
    const { deps, order, relaunch } = setup();
    // when
    await restartIntoBeta(deps);
    // then
    expect(order).toEqual(['gh repos/tahardi/dotclaude/commits/beta', `install ${SHA}`, 'build', 'relaunch']);
    const target = betaTarget('~/Documents/code/wts', '/h');
    expect(relaunch).toHaveBeenCalledWith({ ...target, args: [...target.args, REOPEN_BETA_FLAG] });
  });

  test('does not install, build or relaunch when reading the beta tip fails', async () => {
    // given
    const { deps, build, relaunch, installBeta } = setup();
    deps.run.mockResolvedValue({ code: 1, stdout: '', stderr: 'HTTP 404' });
    // when
    const got = restartIntoBeta(deps);
    // then
    await expect(got).rejects.toThrow('reading tahardi/dotclaude beta tip: HTTP 404');
    expect(installBeta).not.toHaveBeenCalled();
    expect(build).not.toHaveBeenCalled();
    expect(relaunch).not.toHaveBeenCalled();
  });

  test('does not build or relaunch when the dotclaude install fails', async () => {
    // given
    const { deps, build, relaunch } = setup({ install: () => Promise.reject(new Error('fetching dotclaude beta: x')) });
    // when
    const got = restartIntoBeta(deps);
    // then
    await expect(got).rejects.toThrow('installing beta instructions: fetching dotclaude beta: x');
    expect(build).not.toHaveBeenCalled();
    expect(relaunch).not.toHaveBeenCalled();
  });

  test('does not relaunch when the build fails', async () => {
    // given
    const { deps, relaunch } = setup({ build: () => Promise.reject(new Error('building beta: syntax error')) });
    // when
    const got = restartIntoBeta(deps);
    // then
    await expect(got).rejects.toThrow('building beta: syntax error');
    expect(relaunch).not.toHaveBeenCalled();
  });
});
