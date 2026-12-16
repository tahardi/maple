import { dirname } from 'node:path/posix';
import type { ExecResult, Runner } from '@main/remote/runner';
import { errorText } from '@shared/errors/errorText';
import { NO_FSMONITOR, NO_HOOKS, NO_LAZY_FETCH, runGit } from '../gitRunner';
import { noFiltersEnv } from '../noFiltersEnv';
import { currentBranch } from '../repoIdentity';
import { worktreeGitDir } from '../worktreeGitDir';
import type { CleanupResult } from './cleanupResult';

async function git(runner: Runner, repo: string, env: Record<string, string>, args: string[]): Promise<void> {
  const step = `removing worktree: running git ${args.join(' ')}`;
  let result: ExecResult;
  try {
    const pairs = [NO_LAZY_FETCH, ...Object.entries(env).map(([key, value]) => `${key}=${value}`)];
    result = await runner.exec(['env', ...pairs, 'git', '-C', repo, ...NO_FSMONITOR, ...NO_HOOKS, ...args]);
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
  const noFilters = await noFiltersEnv(runner, worktree);
  const status = await runGit(runner, worktree, ['status', '--porcelain'], [0], noFilters);
  if (status.stdout.trim() !== '') {
    return { kind: 'skipped', reason: 'uncommitted changes' };
  }
  const inPr = await runGit(runner, worktree, ['merge-base', '--is-ancestor', 'HEAD', prHeadSha], [0, 1, 128]);
  if (inPr.code !== 0) {
    return { kind: 'skipped', reason: 'local commits not in the PR' };
  }
  const branch = await currentBranch(runner, worktree);
  if (branch === 'HEAD') {
    return { kind: 'skipped', reason: 'no branch checked out' };
  }
  await git(runner, repo, noFilters, ['worktree', 'remove', worktree]);
  await git(runner, repo, noFilters, ['worktree', 'prune']);
  await git(runner, repo, noFilters, ['branch', '-D', branch]);
  return { kind: 'removed', branch };
}
