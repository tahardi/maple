import type { Runner } from '@main/remote/runner';
import { NO_FSMONITOR, NO_HOOKS } from '../gitRunner';
import type { WorktreePlan } from './worktreePlan';

async function git(runner: Runner, repo: string, args: string[], okCodes = [0]): Promise<number> {
  const result = await runner.exec(['git', '-C', repo, ...NO_FSMONITOR, ...NO_HOOKS, ...args]);
  if (!okCodes.includes(result.code)) {
    throw new Error(`creating worktree ${args.join(' ')}: ${result.stderr.trim()}`);
  }
  return result.code;
}

export async function createCardWorktree(runner: Runner, { repo, path, branch }: WorktreePlan): Promise<boolean> {
  const exists = await runner.exec(['test', '-e', path]);
  if (exists.code === 0) {
    return false;
  }
  await git(runner, repo, ['fetch', 'origin']);
  const found = await git(runner, repo, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], [0, 1]);
  const add = found === 0 ? [path, branch] : ['-b', branch, '--no-track', path, 'origin/main'];
  await git(runner, repo, ['worktree', 'add', ...add]);
  return true;
}
