import { readdirSync, type Dirent } from 'node:fs';
import { join } from 'node:path';
import { errorText } from '@shared/errors/errorText';

function claudePaths(dir: string): string[] {
  return [join(dir, '.claude'), join(dir, '.mcp.json')];
}

function entries(worktreesDir: string): Dirent[] {
  try {
    return readdirSync(worktreesDir, { withFileTypes: true });
  } catch (err) {
    if (err instanceof Error && 'code' in err && err.code === 'ENOENT') {
      return [];
    }
    throw new Error(`reading worktrees dir: ${errorText(err)}`);
  }
}

export function worktreeClaudePaths(worktreesDir: string): string[] {
  const worktrees = entries(worktreesDir)
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  return [...claudePaths(worktreesDir), ...worktrees.flatMap((name) => claudePaths(join(worktreesDir, name)))];
}
