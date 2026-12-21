import { useEffect, useRef, type RefObject } from 'react';
import { doubleTap } from './doubleTap';
import type { Dictation } from './useDictation';

const DOUBLE_TAP_MS = 400;

export function useDictationKeys(host: RefObject<HTMLElement | null>, dictation: Dictation, enabled: boolean): void {
  const latest = useRef({ dictation, enabled });

  useEffect(() => {
    latest.current = { dictation, enabled };
  }, [dictation, enabled]);

  useEffect(() => {
    const shown = () => host.current?.checkVisibility() === true;
    const toggle = () => {
      const { dictation: now, enabled: on } = latest.current;
      if (on || now.phase !== 'idle') {
        now.toggle();
      }
    };
    const tap = doubleTap(DOUBLE_TAP_MS);
    const onKey = (e: KeyboardEvent) => {
      if (!shown()) {
        return;
      }
      const { phase, cancel } = latest.current.dictation;
      if (e.type === 'keydown' && e.key === 'Escape' && (phase === 'listening' || phase === 'starting')) {
        e.preventDefault();
        e.stopPropagation();
        cancel();
        return;
      }
      if (tap(e)) {
        toggle();
      }
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKey, true);
    const off = window.maple.dictation.onToggle(() => {
      if (shown()) {
        toggle();
      }
    });
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKey, true);
      off();
    };
  }, [host]);
}
