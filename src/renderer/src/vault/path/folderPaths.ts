import { parentOf } from './parentOf';

export function folderPaths(folders: readonly string[], notes: readonly string[]): string[] {
  const all = new Set<string>();
  for (const start of [...folders, ...notes.map(parentOf)]) {
    for (let at = start; at !== '' && !all.has(at); at = parentOf(at)) {
      all.add(at);
    }
  }
  return [...all].sort((a, b) => a.localeCompare(b));
}
