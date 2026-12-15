import type { ExecResult, Runner } from '@main/remote/runner';
import { errorText } from '@shared/errors/errorText';
import type { WorktreePlan } from '../cardWorktree/worktreePlan';
import { NO_FSMONITOR, NO_HOOKS, runGit } from '../gitRunner';
import { noFiltersEnv } from '../noFiltersEnv';
import { currentBranch, headSha } from '../repoIdentity';

const CREATING = 'creating review worktree';
const UPDATING = 'updating review worktree';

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

async function holdsNoWork(runner: Runner, path: string): Promise<boolean> {
  const status = await runGit(runner, path, ['status', '--porcelain'], [0], await noFiltersEnv(runner, path));
  if (status.stdout.trim() !== '') {
    return false;
  }
  const pushed = await runGit(runner, path, ['merge-base', '--fork-point', '@{upstream}', 'HEAD'], [0, 1]);
  return pushed.stdout.trim() === (await headSha(runner, path));
}

async function updatingStep<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (err) {
    throw new Error(`${UPDATING}: ${errorText(err)}`, { cause: err });
  }
}

export async function prepareReviewWorktree(
  runner: Runner,
  { repo, path, branch }: WorktreePlan,
): Promise<'created' | 'updated'> {
  let exists: ExecResult;
  try {
    exists = await runner.exec(['test', '-e', path]);
  } catch (err) {
    throw new Error(`${CREATING}: checking ${path}: ${errorText(err)}`, { cause: err });
  }
  if (exists.code !== 0) {
    await git(runner, CREATING, repo, ['fetch', 'origin', `refs/heads/${branch}`]);
    await git(runner, CREATING, repo, [
      'worktree',
      'add',
      '--track',
      '-b',
      branch,
      path,
      `refs/remotes/origin/${branch}`,
    ]);
    return 'created';
  }
  const current = await updatingStep(currentBranch(runner, path));
  if (current !== branch) {
    throw new Error(`${UPDATING}: ${path} is on ${current}, not ${branch}`);
  }
  await git(runner, UPDATING, path, ['fetch', 'origin', `refs/heads/${branch}`]);
  const move = (await updatingStep(holdsNoWork(runner, path))) ? ['reset', '--keep'] : ['merge', '--ff-only'];
  await git(runner, UPDATING, path, [...move, '@{upstream}']);
  return 'updated';
}
