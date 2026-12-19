import { readFile } from 'node:fs/promises';
import { posix } from 'node:path';
import type { Runner } from '@main/app/preflight';
import type { InstructionsTarget } from '@shared/types/app/instructionsTarget';
import { betaPaths } from './betaPaths';

export const INSTALL_TIMEOUT_MS = 300_000;

async function readCommit(path: string): Promise<string | null> {
  try {
    return (await readFile(path, 'utf8')).trim() || null;
  } catch (err) {
    if (err instanceof Error && 'code' in err && err.code === 'ENOENT') {
      return null;
    }
    throw err;
  }
}

function betaWorktree(worktreesDir: string, home: string): string {
  const plan = betaPaths(worktreesDir, home).plans.find((p) => posix.basename(p.repo) === 'dotclaude');
  if (plan === undefined) {
    throw new Error('finding the dotclaude beta worktree: betaPaths has no dotclaude plan');
  }
  return plan.path;
}

export function hostInstructions(run: Runner, worktreesDir: () => string, home: string): InstructionsTarget {
  const installSh = posix.join(home, 'Documents/code/dotclaude/install.sh');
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
    installBeta: async (sha) => {
      const worktree = betaWorktree(worktreesDir(), home);
      await step('fetching dotclaude beta', 'git', ['-C', worktree, 'fetch', 'origin', 'beta']);
      await step('running install.sh desktop-instructions', 'bash', [installSh, 'desktop-instructions', worktree, sha]);
    },
    restoreMain: () => step('running install.sh desktop', 'bash', [installSh, 'desktop']),
  };
}
