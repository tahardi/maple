import { useState } from 'react';
import { movedPath } from '../path/movedPath';
import { pushRecent } from './pushRecent';

const RECENT_KEY = 'maple.vault.recent';

function load(): string[] {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]');
    return Array.isArray(raw) ? raw.filter((p): p is string => typeof p === 'string') : [];
  } catch {
    return [];
  }
}

function store(recent: readonly string[]) {
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(recent));
  } catch {
    return;
  }
}

export function useRecentNotes() {
  const [recent, setRecent] = useState<readonly string[]>(load);

  const update = (next: (current: readonly string[]) => readonly string[]) => {
    setRecent((current) => {
      const changed = next(current);
      store(changed);
      return changed;
    });
  };

  return {
    recent,
    add: (path: string) => {
      update((current) => pushRecent(current, path));
    },
    move: (from: string, to: string) => {
      update((current) => [...new Set(current.map((path) => movedPath(path, from, to)))]);
    },
  };
}
