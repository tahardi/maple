import type { ExecResult, Runner } from '@main/remote/runner';
import { errorText } from '@shared/errors/errorText';
import type { WorktreePlan } from '../cardWorktree/worktreePlan';
import { NO_FSMONITOR, NO_HOOKS } from '../gitRunner';
import { currentBranch } from '../repoIdentity';

async function git(runner: Runner, doing: string, cwd: string, args: string[]): Promise<void> {
  const step = `${doing}: running git ${args.join(' ')}`;
  let result: ExecResult;
  try {
    result = await runner.exec(['git', '-C', cwd, ...NO_FSMONITOR, ...NO_HOOKS, ...args]);
  } catch (err) {
    throw new Error(`${step}: ${errorText(err)}`, { cause: err });
  }
  if (result.code !== 0) {
    throw new Error(`${step}: ${result.stderr.trim()}`);
  }
}

export async function prepareReviewWorktree(
  runner: Runner,
  { repo, path, branch }: WorktreePlan,
): Promise<'created' | 'updated'> {
  const creating = 'creating review worktree';
  const updating = 'updating review worktree';
  let exists: ExecResult;
  try {
    exists = await runner.exec(['test', '-e', path]);
  } catch (err) {
    throw new Error(`${creating}: checking ${path}: ${errorText(err)}`, { cause: err });
  }
  if (exists.code !== 0) {
    await git(runner, creating, repo, ['fetch', 'origin', branch]);
    await git(runner, creating, repo, ['worktree', 'add', '--track', '-b', branch, path, `origin/${branch}`]);
    return 'created';
  }
  let current: string;
  try {
    current = await currentBranch(runner, path);
  } catch (err) {
    throw new Error(`${updating}: ${errorText(err)}`, { cause: err });
  }
  if (current !== branch) {
    throw new Error(`${updating}: ${path} is on ${current}, not ${branch}`);
  }
  await git(runner, updating, path, ['fetch', 'origin', branch]);
  await git(runner, updating, path, ['merge', '--ff-only', '@{upstream}']);
  return 'updated';
}
