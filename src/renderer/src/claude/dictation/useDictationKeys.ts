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
    const tap = doubleTap(DOUBLE_TAP_MS);
    const onKey = (e: KeyboardEvent) => {
      if (!shown()) {
        return;
      }
      const { dictation: d, enabled: on } = latest.current;
      const recording = d.phase === 'listening' || d.phase === 'starting';
      if (e.type === 'keydown' && e.key === 'Escape' && recording) {
        e.preventDefault();
        e.stopPropagation();
        d.cancel();
        return;
      }
      if (tap(e) && on) {
        d.toggle();
      }
    };
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('keyup', onKey, true);
    const off = window.maple.dictation.onToggle(() => {
      if (shown() && latest.current.enabled) {
        latest.current.dictation.toggle();
      }
    });
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('keyup', onKey, true);
      off();
    };
  }, [host]);
}
