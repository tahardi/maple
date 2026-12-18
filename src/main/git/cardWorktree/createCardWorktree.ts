import type { ExecResult, Runner } from '@main/remote/runner';
import { errorText } from '@shared/errors/errorText';
import { NO_FSMONITOR, NO_HOOKS } from '../gitRunner';
import type { WorktreePlan } from './worktreePlan';

async function git(runner: Runner, repo: string, args: string[], okCodes = [0]): Promise<number> {
  const step = `creating worktree: running git ${args.join(' ')}`;
  let result: ExecResult;
  try {
    result = await runner.exec(['git', '-C', repo, ...NO_FSMONITOR, ...NO_HOOKS, ...args]);
  } catch (err) {
    throw new Error(`${step}: ${errorText(err)}`, { cause: err });
  }
  if (!okCodes.includes(result.code)) {
    throw new Error(`${step}: ${result.stderr.trim()}`);
  }
  return result.code;
}

export async function createCardWorktree(
  runner: Runner,
  { repo, path, branch }: WorktreePlan,
  from = 'origin/main',
): Promise<boolean> {
  let exists: ExecResult;
  try {
    exists = await runner.exec(['test', '-e', path]);
  } catch (err) {
    throw new Error(`creating worktree: checking ${path}: ${errorText(err)}`, { cause: err });
  }
  if (exists.code === 0) {
    return false;
  }
  await git(runner, repo, ['fetch', 'origin']);
  const found = await git(runner, repo, ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], [0, 1]);
  const add = found === 0 ? [path, branch] : ['-b', branch, '--no-track', path, from];
  await git(runner, repo, ['worktree', 'add', ...add]);
  return true;
}
