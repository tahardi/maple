import { readdir, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute, join } from 'node:path';
import { expandHome } from './config';

const MAX_CHOICES = 200;

export function tildePath(path: string): string {
  const home = homedir();
  return path === home || path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;
}

async function isFolder(path: string): Promise<boolean> {
  return stat(path).then(
    (found) => found.isDirectory(),
    () => false,
  );
}

export async function pathChoices(text: string): Promise<string[]> {
  const base = text.slice(0, text.lastIndexOf('/') + 1);
  const typed = text.slice(base.length);
  const folder = expandHome(base);
  if (!isAbsolute(folder)) {
    return [];
  }
  try {
    const names = (await readdir(folder))
      .filter((name) => name.startsWith(typed) && (typed.startsWith('.') || !name.startsWith('.')))
      .sort()
      .slice(0, MAX_CHOICES);
    return await Promise.all(
      names.map(async (name) => `${base}${name}${(await isFolder(join(folder, name))) ? '/' : ''}`),
    );
  } catch {
    return [];
  }
}
