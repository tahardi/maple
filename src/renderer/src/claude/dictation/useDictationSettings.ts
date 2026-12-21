import { useEffect, useState } from 'react';
import type { DictationSettings } from '@shared/types/dictation/dictationSettings';

export function useDictationSettings(): DictationSettings | null {
  const [settings, setSettings] = useState<DictationSettings | null>(null);
  useEffect(() => {
    let live = true;
    window.maple.dictation.settings().then(
      (loaded) => {
        if (live) {
          setSettings((pushed) => pushed ?? loaded);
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
