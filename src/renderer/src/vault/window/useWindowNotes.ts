import { useEffect, useState } from 'react';
import { VAULT_PREFIX } from '@renderer/card/vault/VaultSwitch';
import { closeFiles } from '@renderer/card/viewer/tabs/closeFiles';

const NOTES_KEY = 'maple.noteWindow';

type WindowNotes = { openFiles: readonly string[]; activeFile: string | null };

function load(): WindowNotes {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(NOTES_KEY) ?? 'null');
    if (typeof raw !== 'object' || raw === null || !('openFiles' in raw) || !Array.isArray(raw.openFiles)) {
      return { openFiles: [], activeFile: null };
    }
    const openFiles = raw.openFiles.filter((f): f is string => typeof f === 'string' && f.startsWith(VAULT_PREFIX));
    const active = 'activeFile' in raw && typeof raw.activeFile === 'string' ? raw.activeFile : null;
    return { openFiles, activeFile: active !== null && openFiles.includes(active) ? active : (openFiles[0] ?? null) };
  } catch {
    return { openFiles: [], activeFile: null };
  }
}

function store(notes: WindowNotes) {
  try {
    localStorage.setItem(NOTES_KEY, JSON.stringify(notes));
  } catch {
    return;
  }
}

function withNote(notes: WindowNotes, path: string): WindowNotes {
  const file = `${VAULT_PREFIX}${path}`;
  return {
    openFiles: notes.openFiles.includes(file) ? notes.openFiles : [...notes.openFiles, file],
    activeFile: file,
  };
}

export function useWindowNotes(first: string | null) {
  const [notes, setNotes] = useState<WindowNotes>(() => {
    const start = first === null ? load() : withNote({ openFiles: [], activeFile: null }, first);
    store(start);
    return start;
  });

  const update = (next: (current: WindowNotes) => WindowNotes) => {
    setNotes((current) => {
      const changed = next(current);
      store(changed);
      return changed;
    });
  };

  useEffect(
    () =>
      window.maple.vault.onPopIn((path) => {
        update((current) => withNote(current, path));
      }),
    [],
  );

  return {
    ...notes,
    activate: (file: string) => {
      update((current) => ({ ...current, activeFile: file }));
    },
    close: (files: readonly string[]) => {
      update((current) => closeFiles(current.openFiles, current.activeFile, files));
    },
  };
}
