import { join } from 'node:path';
import type { Runner } from '@main/remote/runner';
import { matchWorktrees } from '@shared/worktree/worktree';

export async function findWorktrees(runner: Runner, worktreesDir: string, cardKey: string): Promise<string[]> {
  const result = await runner.exec([
    'find',
    worktreesDir,
    '-mindepth',
    '1',
    '-maxdepth',
    '1',
    '-type',
    'd',
    '-printf',
    '%f\\0%T@\\0',
  ]);
  if (result.code !== 0) {
    throw new Error(`finding worktrees: ${result.stderr.trim()}`);
  }

  const parts = result.stdout.split('\0');
  const entries: { name: string; mtimeMs: number }[] = [];
  for (let i = 0; i + 1 < parts.length; i += 2) {
    entries.push({ name: parts[i], mtimeMs: Number(parts[i + 1]) * 1000 });
  }
  return matchWorktrees(entries, cardKey).map((name) => join(worktreesDir, name));
}
