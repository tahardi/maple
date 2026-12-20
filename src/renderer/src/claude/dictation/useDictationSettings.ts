import { useEffect, useState } from 'react';
import type { DictationSettings } from '@shared/types/dictation/dictationSettings';

export function useDictationSettings(): DictationSettings | null {
  const [settings, setSettings] = useState<DictationSettings | null>(null);
  useEffect(() => {
    let live = true;
    window.maple.dictation.settings().then(
      (next) => {
        if (live) {
          setSettings(next);
        }
      },
      () => undefined,
    );
    const off = window.maple.dictation.onSettings(setSettings);
    return () => {
      live = false;
      off();
    };
  }, []);
  return settings;
}
