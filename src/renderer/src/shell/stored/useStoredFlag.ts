import { useCallback, useEffect, useState, type Dispatch, type SetStateAction } from 'react';

function load(key: string, initial: boolean): boolean {
  try {
    const saved = localStorage.getItem(key);
    return saved === 'true' || saved === 'false' ? saved === 'true' : initial;
  } catch {
    return initial;
  }
}

export function useStoredFlag(key: string, initial: boolean): [boolean, Dispatch<SetStateAction<boolean>>] {
  const [flag, setFlag] = useState(() => load(key, initial));
  const [changed, setChanged] = useState(false);

  useEffect(() => {
    if (!changed) {
      return;
    }
    try {
      localStorage.setItem(key, String(flag));
    } catch {
      return;
    }
  }, [key, flag, changed]);

  const set = useCallback<Dispatch<SetStateAction<boolean>>>((next) => {
    setChanged(true);
    setFlag(next);
  }, []);

  return [flag, set];
}
