import { errorText } from '@shared/errors/errorText';
import type { VaultHit } from '@shared/types/vault/vaultHit';
import { useRef, useState, type ReactNode } from 'react';
import { Notice } from '@renderer/shell/blocks/Notice';
import { PopOutButton } from '../PopOutButton';
import styles from './VaultSearch.module.css';

type Props = {
  selected: string | null;
  onOpen: (path: string) => void;
  onPopOut: (path: string) => void;
  children: ReactNode;
};

type Results = { hits: VaultHit[] } | { error: string };

export function VaultSearch({ selected, onOpen, onPopOut, children }: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Results | null>(null);
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);

  const clear = () => {
    latest.current++;
    setQuery('');
    setResults(null);
    setBusy(false);
  };

  const search = () => {
    const asked = query.trim();
    if (asked === '') {
      return;
    }
    const call = ++latest.current;
    setBusy(true);
    window.maple.vault.search(asked).then(
      (hits) => {
        if (call === latest.current) {
          setBusy(false);
          setResults({ hits });
        }
      },
      (err: unknown) => {
        if (call === latest.current) {
          setBusy(false);
          setResults({ error: errorText(err) });
        }
      },
    );
  };

  const showing = busy || results !== null;

  return (
    <>
      <div className={styles.box}>
        <input
          className={styles.input}
          type="search"
          aria-label="Search vaults"
          placeholder="Search notes, press Enter"
          value={query}
          onChange={(e) => {
            if (e.target.value === '') {
              clear();
            } else {
              setQuery(e.target.value);
            }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              search();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              clear();
            }
          }}
        />
      </div>
      {showing && (
        <section className={styles.results} aria-label="Search results">
          <div className={styles.heading}>
            <h3 className={styles.title}>
              {busy ? 'Searching…' : results !== null && 'hits' in results ? resultCount(results.hits) : 'Search'}
            </h3>
            <button className={styles.clear} data-variant="link" onClick={clear}>
              Clear search
            </button>
          </div>
          {!busy && results !== null && 'error' in results && <Notice tone="danger">{results.error}</Notice>}
          {!busy && results !== null && 'hits' in results && (
            <ul className={styles.list}>
              {results.hits.map((hit, i) => {
                const slash = hit.path.lastIndexOf('/');
                const name = hit.title !== '' ? hit.title : hit.path.slice(slash + 1).replace(/\.md$/, '');
                const folder = hit.path.slice(0, Math.max(slash, 0));
                return (
                  <li
                    key={`${hit.path}:${String(i)}`}
                    className={hit.path === selected ? `${styles.row} ${styles.selected}` : styles.row}
                  >
                    <button
                      className={styles.open}
                      aria-label={`${name} in ${folder}`}
                      title={hit.path}
                      onClick={() => {
                        onOpen(hit.path);
                      }}
                    >
                      <span className={styles.line}>
                        <span className={styles.name}>{name}</span>
                        <span className={styles.folder}>{folder}</span>
                      </span>
                      {hit.heading !== '' && <span className={styles.section}>{hit.heading}</span>}
                      {hit.snippet !== '' && <span className={styles.snippet}>{hit.snippet}</span>}
                    </button>
                    <PopOutButton
                      name={`${name} in ${folder}`}
                      onClick={() => {
                        onPopOut(hit.path);
                      }}
                    />
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
      <div className={styles.rest} hidden={showing}>
        {children}
      </div>
    </>
  );
}

function resultCount(hits: readonly VaultHit[]): string {
  return hits.length === 0 ? 'No matches' : hits.length === 1 ? '1 match' : `${String(hits.length)} matches`;
}
