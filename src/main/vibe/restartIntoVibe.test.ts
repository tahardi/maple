import { describe, expect, test, vi } from 'vitest';
import type { Runner } from '@main/app/preflight';
import type { InstructionsTarget } from '@shared/types/app/instructionsTarget';
import { vibeTarget } from '@main/app/channel/channelTargets';
import { REOPEN_VIBE_FLAG } from './reopenVibe';
import { restartIntoVibe } from './restartIntoVibe';

const SHA = 'd'.repeat(40);

function setup(over: { install?: () => Promise<void>; build?: () => Promise<void> } = {}) {
  const order: string[] = [];
  const run = vi.fn<Runner>((_cmd, args) => {
    order.push(`gh ${args[1]}`);
    return Promise.resolve({ code: 0, stdout: `${SHA}\n`, stderr: '' });
  });
  const installVibe = vi.fn((sha: string) => {
    order.push(`install ${sha}`);
    return (over.install ?? (() => Promise.resolve()))();
  });
  const target: InstructionsTarget = {
    readCommits: () => Promise.resolve({ instructions: null, main: null }),
    installVibe,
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
  return { deps, order, build, relaunch, installVibe };
}

describe('restartIntoVibe', () => {
  test('installs the dotclaude vibe tip, builds vibe, then relaunches into it', async () => {
    // given
    const { deps, order, relaunch } = setup();
    // when
    await restartIntoVibe(deps);
    // then
    expect(order).toEqual(['gh repos/tahardi/dotclaude/commits/vibe', `install ${SHA}`, 'build', 'relaunch']);
    const target = vibeTarget('~/Documents/code/wts', '/h');
    expect(relaunch).toHaveBeenCalledWith({ ...target, args: [...target.args, REOPEN_VIBE_FLAG] });
  });

  test('does not install, build or relaunch when reading the vibe tip fails', async () => {
    // given
    const { deps, build, relaunch, installVibe } = setup();
    deps.run.mockResolvedValue({ code: 1, stdout: '', stderr: 'HTTP 404' });
    // when
    const got = restartIntoVibe(deps);
    // then
    await expect(got).rejects.toThrow('reading tahardi/dotclaude vibe tip: HTTP 404');
    expect(installVibe).not.toHaveBeenCalled();
    expect(build).not.toHaveBeenCalled();
    expect(relaunch).not.toHaveBeenCalled();
  });

  test('does not build or relaunch when the dotclaude install fails', async () => {
    // given
    const { deps, build, relaunch } = setup({ install: () => Promise.reject(new Error('fetching dotclaude vibe: x')) });
    // when
    const got = restartIntoVibe(deps);
    // then
    await expect(got).rejects.toThrow('installing vibe instructions: fetching dotclaude vibe: x');
    expect(build).not.toHaveBeenCalled();
    expect(relaunch).not.toHaveBeenCalled();
  });

  test('does not relaunch when the build fails', async () => {
    // given
    const { deps, relaunch } = setup({ build: () => Promise.reject(new Error('building vibe: syntax error')) });
    // when
    const got = restartIntoVibe(deps);
    // then
    await expect(got).rejects.toThrow('building vibe: syntax error');
    expect(relaunch).not.toHaveBeenCalled();
  });
});
