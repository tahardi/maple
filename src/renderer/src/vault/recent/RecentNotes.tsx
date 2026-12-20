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
          const slash = path.lastIndexOf('/');
          const name = path.slice(slash + 1).replace(/\.md$/, '');
          const folder = path.slice(0, Math.max(slash, 0));
          const label = folder === '' ? name : `${name} in ${folder}`;
          return (
            <li key={path} className={path === selected ? `${styles.row} ${styles.selected}` : styles.row}>
              <button
                className={styles.open}
                aria-label={label}
                title={path}
                onClick={() => {
                  onOpen(path);
                }}
              >
                <span className={styles.name}>{name}</span>
                {folder !== '' && <span className={styles.folder}>{folder}</span>}
              </button>
              <PopOutButton
                name={label}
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
