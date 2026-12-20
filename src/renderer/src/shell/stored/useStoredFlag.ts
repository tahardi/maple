import { useEffect, useState, type Dispatch, type SetStateAction } from 'react';

function load(key: string, initial: boolean): boolean {
  try {
    const saved = localStorage.getItem(key);
    return saved === 'true' ? true : saved === 'false' ? false : initial;
  } catch {
    return initial;
  }
}

export function useStoredFlag(key: string, initial: boolean): [boolean, Dispatch<SetStateAction<boolean>>] {
  const [flag, setFlag] = useState(() => load(key, initial));
  useEffect(() => {
    try {
      localStorage.setItem(key, String(flag));
    } catch {
      return;
    }
  }, [key, flag]);
  return [flag, setFlag];
}
