import { errorText } from '@shared/errors/errorText';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { NoteFileStatus } from './noteFileStatus';

export const SAVE_DELAY_MS = 700;

export function useNoteFile(path: string) {
  const [text, setText] = useState<string | null>(null);
  const [status, setStatus] = useState<NoteFileStatus>('loading');
  const [error, setError] = useState<string | null>(null);
  const pending = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flush = useCallback(() => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    const next = pending.current;
    if (next === null) {
      return;
    }
    pending.current = null;
    setStatus('saving');
    window.maple.vault.write(path, next).then(
      () => {
        setError(null);
        setStatus(pending.current === null ? 'saved' : 'unsaved');
      },
      (err: unknown) => {
        pending.current ??= next;
        setError(`saving note: ${errorText(err)}`);
        setStatus('unsaved');
      },
    );
  }, [path]);

  const edit = (next: string) => {
    pending.current = next;
    setText(next);
    setStatus('unsaved');
    if (timer.current !== null) {
      clearTimeout(timer.current);
    }
    timer.current = setTimeout(flush, SAVE_DELAY_MS);
  };

  useEffect(() => {
    let live = true;
    const load = () => {
      window.maple.vault.read(path).then(
        (read) => {
          if (live && pending.current === null) {
            setText(read);
            setStatus((current) => (current === 'loading' ? 'saved' : current));
          }
        },
        (err: unknown) => {
          if (live) {
            setError(`reading note: ${errorText(err)}`);
          }
        },
      );
    };
    load();
    const off = window.maple.vault.onChanged(load);
    window.addEventListener('beforeunload', flush);
    window.addEventListener('focus', load);
    return () => {
      live = false;
      off();
      window.removeEventListener('beforeunload', flush);
      window.removeEventListener('focus', load);
      flush();
    };
  }, [path, flush]);

  return { text, status, error, edit, flush };
}
