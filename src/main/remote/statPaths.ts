import { isAbsolute } from 'node:path';
import type { Runner } from './runner';

export type PathInfo = { type: string; size: number; stamp: string };

const MISSING = /No such file or directory$/;

export async function statPaths(runner: Runner, cwd: string, paths: string[]): Promise<Map<string, PathInfo>> {
  const found = new Map<string, PathInfo>();
  if (paths.length === 0) {
    return found;
  }

  // ponytail: all paths go in one argv, so over SSH about 2,500 changed files hit Linux's 128 KiB argument cap;
  // upgrade by sending the paths NUL-separated on stdin to xargs -0 find
  const args = paths.map((path) => (isAbsolute(path) ? path : `./${path}`));
  const result = await runner.exec(['find', ...args, '-maxdepth', '0', '-printf', '%y\\0%s\\0%T@\\0%p\\0'], { cwd });
  const stderr = result.stderr.trim();
  const onlyMissing = stderr.split('\n').every((line) => MISSING.test(line));
  if (result.code !== 0 && !(result.code === 1 && onlyMissing)) {
    throw new Error(`stating files: ${stderr}`);
  }

  const parts = result.stdout.split('\0');
  for (let i = 0; i + 3 < parts.length; i += 4) {
    const [type, size, mtime, printed] = parts.slice(i, i + 4);
    const path = printed.startsWith('./') ? printed.slice(2) : printed;
    found.set(path, { type, size: Number(size), stamp: `${size}:${mtime}` });
  }
  return found;
}
