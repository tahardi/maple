import { dirname } from 'node:path/posix';
import type { ExecResult, Runner } from '@main/remote/runner';
import { errorText } from '@shared/errors/errorText';
import { NO_FSMONITOR, NO_HOOKS, runGit } from '../gitRunner';
import { currentBranch, headSha } from '../repoIdentity';
import { worktreeGitDir } from '../worktreeGitDir';
import type { CleanupResult } from './cleanupResult';

async function git(runner: Runner, repo: string, args: string[]): Promise<void> {
  const step = `removing worktree: running git ${args.join(' ')}`;
  let result: ExecResult;
  try {
    result = await runner.exec(['git', '-C', repo, ...NO_FSMONITOR, ...NO_HOOKS, ...args]);
  } catch (err) {
    throw new Error(`${step}: ${errorText(err)}`, { cause: err });
  }
  if (result.code !== 0) {
    throw new Error(`${step}: ${result.stderr.trim()}`);
  }
}

export async function cleanupWorktree(runner: Runner, worktree: string, prHeadSha: string): Promise<CleanupResult> {
  const { commonDir } = await worktreeGitDir(runner, worktree);
  const repo = dirname(commonDir);
  const status = await runGit(runner, worktree, ['status', '--porcelain']);
  if (status.stdout.trim() !== '') {
    return { kind: 'skipped', reason: 'uncommitted changes' };
  }
  if ((await headSha(runner, worktree)) !== prHeadSha) {
    return { kind: 'skipped', reason: 'local commits not in the PR' };
  }
  const branch = await currentBranch(runner, worktree);
  if (branch === 'HEAD') {
    return { kind: 'skipped', reason: 'no branch checked out' };
  }
  await git(runner, repo, ['worktree', 'remove', worktree]);
  await git(runner, repo, ['worktree', 'prune']);
  await git(runner, repo, ['branch', '-D', branch]);
  return { kind: 'removed', branch };
}
