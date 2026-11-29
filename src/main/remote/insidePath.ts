import { resolve } from 'node:path';
import { isInside } from '@main/util/paths';
import type { Runner } from './runner';

export async function insidePath(runner: Runner, worktree: string, path: string): Promise<string | null> {
  const result = await runner.exec(['realpath', '-m', '--', worktree, resolve(worktree, path)]);
  const lines = result.stdout.split('\n').filter((line) => line !== '');
  if (result.code !== 0 || lines.length !== 2) {
    return null;
  }

  const [root, full] = lines;
  return isInside(root, full) ? full : null;
}
