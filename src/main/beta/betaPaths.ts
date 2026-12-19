import { posix } from 'node:path';
import type { WorktreePlan } from '@main/git/cardWorktree/worktreePlan';

export function betaPaths(
  worktreesDir: string,
  home: string,
  sessionId: string | null = null,
): { cwd: string; plans: WorktreePlan[] } {
  const wts = worktreesDir.startsWith('~/') ? posix.join(home, worktreesDir.slice(2)) : worktreesDir;
  const code = posix.dirname(wts);
  const id = sessionId?.slice(0, 8) ?? null;
  const branch = id === null ? 'beta' : `beta-${id}`;
  const plan = (name: string, folder: string): WorktreePlan => ({
    repo: posix.join(code, name),
    path: posix.join(wts, id === null ? folder : `${name}-beta-${id}`),
    branch,
  });
  return {
    cwd: posix.join(code, 'maple'),
    plans: [plan('maple', 'maple-beta-work'), plan('dotclaude', 'dotclaude-beta')],
  };
}
