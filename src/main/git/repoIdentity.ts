import { basename, dirname } from 'node:path';
import type { Runner } from '@main/remote/runner';
import { runGit } from './gitRunner';

async function gitText(runner: Runner, worktree: string, args: string[]): Promise<string> {
  return (await runGit(runner, worktree, args)).stdout.trim();
}

export async function currentBranch(runner: Runner, worktree: string): Promise<string> {
  return gitText(runner, worktree, ['rev-parse', '--abbrev-ref', 'HEAD']);
}

export async function headSha(runner: Runner, worktree: string): Promise<string> {
  return gitText(runner, worktree, ['rev-parse', 'HEAD']);
}

export async function gitCommonDir(runner: Runner, worktree: string): Promise<string> {
  return gitText(runner, worktree, ['rev-parse', '--path-format=absolute', '--git-common-dir']);
}

async function originUrl(runner: Runner, worktree: string): Promise<string | null> {
  const result = await runGit(runner, worktree, ['remote', 'get-url', 'origin'], [0, 2, 128]);
  return result.code === 0 ? result.stdout.trim() : null;
}

export async function repoName(runner: Runner, worktree: string): Promise<string> {
  const url = await originUrl(runner, worktree);
  if (url === null) {
    return basename(dirname(await gitCommonDir(runner, worktree)));
  }
  const path = url.replace(/\/+$/, '').replace(/\.git$/, '');
  return path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf(':')) + 1);
}

const GITHUB_REMOTE = /^(?:https:\/\/github\.com\/|git@github\.com:)([^/]+\/[^/]+?)(?:\.git)?\/*$/;

export async function originRepo(runner: Runner, worktree: string): Promise<string | null> {
  const url = await originUrl(runner, worktree);
  return url === null ? null : (GITHUB_REMOTE.exec(url)?.[1] ?? null);
}

export async function commitExists(runner: Runner, worktree: string, name: string): Promise<boolean> {
  const result = await runGit(runner, worktree, ['rev-parse', '--verify', '--quiet', `${name}^{commit}`], [0, 1]);
  return result.code === 0;
}

export async function defaultBranch(runner: Runner, worktree: string): Promise<string | null> {
  const head = await gitText(runner, worktree, [
    'symbolic-ref',
    '--quiet',
    '--short',
    'refs/remotes/origin/HEAD',
  ]).catch(() => '');
  const candidates = [head, 'origin/main', 'origin/master', 'main', 'master'].filter((name) => name !== '');
  for (const name of candidates) {
    if (await commitExists(runner, worktree, name)) {
      return name;
    }
  }
  return null;
}
