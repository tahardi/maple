import { readdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { expandHome } from './config';

const MAX_CHOICES = 200;

export function tildePath(path: string): string {
  const home = homedir();
  return path === home || path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path;
}

export async function pathChoices(text: string): Promise<string[]> {
  const slash = text.lastIndexOf('/');
  if (slash < 0) {
    return [];
  }
  const base = text.slice(0, slash + 1);
  const prefix = text.slice(slash + 1);
  try {
    const entries = await readdir(expandHome(base), { withFileTypes: true });
    return entries
      .filter((e) => e.name.startsWith(prefix) && (prefix.startsWith('.') || !e.name.startsWith('.')))
      .map((e) => `${base}${e.name}${e.isDirectory() ? '/' : ''}`)
      .sort()
      .slice(0, MAX_CHOICES);
  } catch {
    return [];
  }
}
