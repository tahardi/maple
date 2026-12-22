import { posix } from 'node:path';
import type { RunCommand } from '@main/app/channel/buildVibe';
import { releaseTarget, type LaunchTarget } from '@main/app/channel/channelTargets';
import type { Runner } from '@main/app/preflight';
import { vibePaths } from '@main/vibe/vibePaths';
import type { VibeMoves } from '@shared/types/app/vibeMoves';

const GIT_TIMEOUT_MS = 60_000;
const INSTALL_TIMEOUT_MS = 300_000;
const BUILD_TIMEOUT_MS = 600_000;

export type UpdateReleaseDeps = {
  run: RunCommand;
  read: Runner;
  home: string;
  worktreesDir: string;
  behind: VibeMoves;
  relaunch: (target: LaunchTarget) => void;
};

async function pullMain(deps: UpdateReleaseDeps, name: string, repo: string): Promise<void> {
  const branch = await deps.read('git', ['-C', repo, 'symbolic-ref', '--short', 'HEAD'], undefined, GIT_TIMEOUT_MS);
  const current = branch.stdout.trim();
  if (branch.code !== 0 || current !== 'main') {
    throw new Error(`updating ${name}: checking out ${current || 'no branch'}, not main`);
  }
  const status = await deps.read(
    'git',
    ['-C', repo, 'status', '--porcelain', '--untracked-files=no'],
    undefined,
    GIT_TIMEOUT_MS,
  );
  if (status.code !== 0) {
    const reason = status.stderr.trim() || `exiting with code ${String(status.code)}`;
    throw new Error(`updating ${name}: checking for changes: ${reason}`);
  }
  if (status.stdout.trim() !== '') {
    throw new Error(`updating ${name}: the checkout has uncommitted changes`);
  }
  await step(deps, name, 'pulling main', 'git', ['-C', repo, 'pull', '--ff-only', 'origin', 'main'], GIT_TIMEOUT_MS);
}

async function step(
  deps: UpdateReleaseDeps,
  name: string,
  what: string,
  cmd: string,
  args: string[],
  timeoutMs: number,
): Promise<void> {
  const result = await deps.run(cmd, args, timeoutMs);
  if (result.code !== 0) {
    throw new Error(`updating ${name}: ${what}: ${result.stderr.trim() || `exiting with code ${String(result.code)}`}`);
  }
}

export async function updateRelease(deps: UpdateReleaseDeps): Promise<void> {
  const { cwd: maple } = vibePaths(deps.worktreesDir, deps.home);
  const dotclaude = posix.join(posix.dirname(maple), 'dotclaude');
  if (deps.behind.dotclaude > 0) {
    await pullMain(deps, 'dotclaude', dotclaude);
    const installSh = posix.join(dotclaude, 'install.sh');
    await step(deps, 'dotclaude', 'running install.sh desktop', 'bash', [installSh, 'desktop'], INSTALL_TIMEOUT_MS);
  }
  if (deps.behind.maple > 0) {
    await pullMain(deps, 'Maple', maple);
    await step(deps, 'Maple', 'installing', 'make', ['-C', maple, 'install'], BUILD_TIMEOUT_MS);
  }
  deps.relaunch(releaseTarget(deps.home));
}
