import { readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { isAbsolute } from 'node:path';
import { expandHome } from './config';

const MAX_CHOICES = 200;

export function tildePath(path: string): string {
  const home = homedir();
  return path === home || path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;
}

export async function pathChoices(text: string): Promise<string[]> {
  const base = text.slice(0, text.lastIndexOf('/') + 1);
  const typed = text.slice(base.length);
  const folder = expandHome(base);
  if (!isAbsolute(folder)) {
    return [];
  }
  try {
    const entries = await readdir(folder, { withFileTypes: true });
    return entries
      .filter(({ name }) => name.startsWith(typed) && (typed.startsWith('.') || !name.startsWith('.')))
      .map((entry) => `${base}${entry.name}${entry.isDirectory() ? '/' : ''}`)
      .sort()
      .slice(0, MAX_CHOICES);
  } catch {
    return [];
  }
}
