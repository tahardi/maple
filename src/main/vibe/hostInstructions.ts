import { readFile } from 'node:fs/promises';
import { posix } from 'node:path';
import type { Runner } from '@main/app/preflight';
import type { InstructionsTarget } from '@shared/types/app/instructionsTarget';
import type { WorktreePlan } from '@main/git/cardWorktree/worktreePlan';
import { vibePaths } from './vibePaths';
import { SHA } from './vibeRepos';

export const INSTALL_TIMEOUT_MS = 300_000;

async function readCommit(path: string): Promise<string | null> {
  try {
    const text = (await readFile(path, 'utf8')).trim();
    return SHA.test(text) ? text : null;
  } catch (err) {
    if (err instanceof Error && 'code' in err && err.code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

function dotclaudePaths(worktreesDir: string, home: string): { installSh: string; plan: WorktreePlan } {
  const plan = vibePaths(worktreesDir, home).plans.find((p) => posix.basename(p.repo) === 'dotclaude');
  if (plan === undefined) {
    throw new Error('finding the dotclaude vibe worktree: vibePaths has no dotclaude plan');
  }
  return { installSh: posix.join(plan.repo, 'install.sh'), plan };
}

export function hostInstructions(
  run: Runner,
  worktreesDir: () => string,
  home: string,
  prepare: (plan: WorktreePlan) => Promise<boolean>,
): InstructionsTarget {
  const step = async (what: string, cmd: string, args: string[]): Promise<void> => {
    const result = await run(cmd, args, undefined, INSTALL_TIMEOUT_MS);
    if (result.code !== 0) {
      throw new Error(`${what}: ${result.stderr.trim() || `exiting with code ${String(result.code)}`}`);
    }
  };
  return {
    readCommits: async () => ({
      instructions: await readCommit(posix.join(home, '.claude/instructions-commit')),
      main: await readCommit(posix.join(home, '.claude/dotclaude-commit')),
    }),
    installVibe: async (sha) => {
      const { installSh, plan } = dotclaudePaths(worktreesDir(), home);
      const worktree = plan.path;
      await prepare(plan);
      await step('fetching dotclaude vibe', 'git', ['-C', worktree, 'fetch', 'origin', 'vibe']);
      await step('running install.sh desktop-instructions', 'bash', [installSh, 'desktop-instructions', worktree, sha]);
    },
    restoreMain: () =>
      step('running install.sh desktop', 'bash', [dotclaudePaths(worktreesDir(), home).installSh, 'desktop']),
  };
}
