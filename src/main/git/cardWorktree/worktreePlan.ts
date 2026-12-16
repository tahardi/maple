import { posix } from 'node:path';
import { matchWorktrees } from '@shared/worktree/worktree';

export type WorktreePlan = { repo: string; path: string; branch: string };

const COMMAND = /git -C (\S+) worktree add (\S+) -b (\S+) --no-track origin\/main/g;
export const BRANCH = /^[a-z0-9][a-z0-9._/-]*$/;

function expand(path: string, home: string): string | null {
  const full = path.startsWith('~/') ? posix.join(home, path.slice(2)) : path;
  if (!full.startsWith('/') || full.split('/').some((part) => part === '.' || part === '..')) {
    return null;
  }
  return posix.normalize(full);
}

function toPlan(match: RegExpMatchArray, home: string, worktreesDir: string, cardKey: string): WorktreePlan | null {
  const repo = expand(match[1], home);
  const path = expand(match[2], home);
  const branch = match[3];
  const codeDir = posix.dirname(worktreesDir);
  if (repo === null || posix.dirname(repo) !== codeDir || repo === worktreesDir) {
    return null;
  }
  if (
    path === null ||
    posix.dirname(path) !== worktreesDir ||
    !posix.basename(path).startsWith(`${posix.basename(repo)}-`)
  ) {
    return null;
  }
  if (matchWorktrees([{ name: posix.basename(path), mtimeMs: 0 }], cardKey).length === 0) {
    return null;
  }
  if (!BRANCH.test(branch) || branch.includes('..')) {
    return null;
  }
  return { repo, path, branch };
}

export function worktreePlans(
  descriptionMd: string,
  home: string,
  worktreesDir: string,
  cardKey: string,
): WorktreePlan[] {
  const plans: WorktreePlan[] = [];
  for (const match of descriptionMd.matchAll(COMMAND)) {
    const plan = toPlan(match, home, worktreesDir, cardKey);
    if (plan !== null && !plans.some((p) => p.path === plan.path)) {
      plans.push(plan);
    }
  }
  return plans;
}
