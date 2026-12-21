import { errorText } from '@shared/errors/errorText';
import type { VaultHit } from '@shared/types/vault/vaultHit';
import { useRef, useState } from 'react';

type Results = { hits: readonly VaultHit[] } | { error: string };

export type VaultSearchState = {
  query: string;
  results: Results | 'searching' | null;
  type: (query: string) => void;
  run: () => void;
  clear: () => void;
};

export function useVaultSearch(): VaultSearchState {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Results | 'searching' | null>(null);
  const latest = useRef(0);

  const clear = () => {
    latest.current++;
    setQuery('');
    setResults(null);
  };

  const run = () => {
    const asked = query.trim();
    if (asked === '') {
      return;
    }
    const call = ++latest.current;
    const show = (next: Results) => {
      if (call === latest.current) {
        setResults(next);
      }
    };
    setResults('searching');
    window.maple.vault.search(asked).then(
      (hits) => {
        show({ hits });
      },
      (err: unknown) => {
        show({ error: errorText(err) });
      },
    );
  };

  const type = (next: string) => {
    if (next === '') {
      clear();
    } else {
      setQuery(next);
    }
  };

  return { query, results, type, run, clear };
}
