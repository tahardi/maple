import type { Epic } from '@shared/types/jira/epic';
import { EpicLozenge } from '@renderer/home/EpicLozenge';
import styles from './EpicPanel.module.css';

export const NO_EPIC = 'none';

export type EpicCount = { epic: Epic | null; count: number };

type Props = {
  epics: readonly EpicCount[];
  total: number;
  picked: string | null;
  onPick: (key: string | null) => void;
};

export function EpicPanel({ epics, total, picked, onPick }: Props) {
  return (
    <nav aria-label="Epics" className={styles.panel}>
      <h3 className={styles.title}>Epics</h3>
      <button
        className={styles.item}
        aria-pressed={picked === null}
        onClick={() => {
          onPick(null);
        }}
      >
        <span>All cards</span>
        <span className={styles.count}>{total}</span>
      </button>
      {epics.map(({ epic, count }) => {
        const key = epic?.key ?? NO_EPIC;
        return (
          <button
            key={key}
            className={styles.item}
            aria-pressed={picked === key}
            onClick={() => {
              onPick(picked === key ? null : key);
            }}
          >
            {epic ? <EpicLozenge epic={epic} /> : <span>No epic</span>}
            <span className={styles.count}>{count}</span>
          </button>
        );
      })}
    </nav>
  );
}
