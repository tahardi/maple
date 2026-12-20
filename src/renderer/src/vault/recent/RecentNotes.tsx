import { PopOutButton } from '../PopOutButton';
import styles from './RecentNotes.module.css';

type Props = {
  paths: readonly string[];
  selected: string | null;
  onOpen: (path: string) => void;
  onPopOut: (path: string) => void;
};

export function RecentNotes({ paths, selected, onOpen, onPopOut }: Props) {
  if (paths.length === 0) {
    return null;
  }
  return (
    <section className={styles.recent} aria-label="Recent notes">
      <h3 className={styles.heading}>Recent</h3>
      <ul className={styles.list}>
        {paths.map((path) => {
          const name = path.slice(path.lastIndexOf('/') + 1).replace(/\.md$/, '');
          return (
            <li key={path} className={path === selected ? `${styles.row} ${styles.selected}` : styles.row}>
              <button
                className={styles.open}
                title={path}
                onClick={() => {
                  onOpen(path);
                }}
              >
                {name}
              </button>
              <PopOutButton
                name={name}
                onClick={() => {
                  onPopOut(path);
                }}
              />
            </li>
          );
        })}
      </ul>
    </section>
  );
}
