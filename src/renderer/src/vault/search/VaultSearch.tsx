import type { ReactNode } from 'react';
import { Button } from '@renderer/shell/blocks/Button';
import { Notice } from '@renderer/shell/blocks/Notice';
import { parentOf } from '../path/parentOf';
import { PopOutButton } from '../PopOutButton';
import type { VaultSearchState } from './useVaultSearch';
import styles from './VaultSearch.module.css';

type Props = {
  search: VaultSearchState;
  selected: string | null;
  onOpen: (path: string) => void;
  onPopOut: (path: string) => void;
  children: ReactNode;
};

function headingFor(results: NonNullable<VaultSearchState['results']>): string {
  if (results === 'searching') {
    return 'Searching…';
  }
  if ('error' in results) {
    return 'Search failed';
  }
  const count = results.hits.length;
  return count === 0 ? 'No matches' : count === 1 ? '1 match' : `${String(count)} matches`;
}

export function VaultSearch({ search, selected, onOpen, onPopOut, children }: Props) {
  const { query, results, type, run, clear } = search;
  return (
    <>
      <div className={styles.box}>
        <input
          className={styles.input}
          type="search"
          aria-label="Search vaults"
          placeholder="Search notes, press Enter"
          maxLength={200}
          value={query}
          onChange={(e) => {
            type(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              run();
            } else if (e.key === 'Escape') {
              e.preventDefault();
              clear();
            }
          }}
        />
      </div>
      {results !== null && (
        <section className={styles.results} aria-label="Search results">
          <div className={styles.heading}>
            <h3 className={styles.title}>{headingFor(results)}</h3>
            <Button label="Clear search" variant="link" onClick={clear} />
          </div>
          {results !== 'searching' && 'error' in results && <Notice tone="danger">{results.error}</Notice>}
          {results !== 'searching' && 'hits' in results && (
            <ul className={styles.list}>
              {results.hits.map((hit, i) => {
                const name = hit.title === '' ? hit.path.replace(/^.*\/|\.md$/g, '') : hit.title;
                const folder = parentOf(hit.path);
                const label = `${name} in ${folder}`;
                return (
                  <li
                    key={`${hit.path}:${String(i)}`}
                    className={hit.path === selected ? `${styles.row} ${styles.selected}` : styles.row}
                  >
                    <button
                      className={styles.open}
                      aria-label={label}
                      title={hit.path}
                      onClick={() => {
                        onOpen(hit.path);
                      }}
                    >
                      <span className={styles.line}>
                        <span className={styles.name}>{name}</span>
                        <span className={styles.detail}>{folder}</span>
                      </span>
                      {hit.heading !== '' && <span className={styles.detail}>{hit.heading}</span>}
                      {hit.snippet !== '' && <span className={styles.snippet}>{hit.snippet}</span>}
                    </button>
                    <PopOutButton
                      name={label}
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
      <div className={styles.rest} hidden={results !== null}>
        {children}
      </div>
    </>
  );
}
