import type { JiraStatus } from '@shared/types/jira/jiraStatus';
import type { Sprint } from '@shared/types/jira/sprint';
import { othersCard } from '@shared/jira/othersCard';
import type { ReactNode } from 'react';
import styles from './Board.module.css';
import { CardTile } from './CardTile';
import { useDoneOpen } from './useDoneOpen';
import { useMaple } from '@renderer/store';

type Props = {
  projectKey: string;
  sprint: Sprint;
  me: string | null;
  selected: ReadonlySet<string>;
  onSelect: (key: string) => void;
  onToggle: (key: string) => void;
  openKeys: ReadonlySet<string>;
  starting: ReadonlySet<string>;
  onStart: (key: string) => void;
  queued: readonly string[];
  status: ReactNode;
  filter: ReactNode;
};

const COLUMNS: readonly JiraStatus[] = ['To Do', 'In Progress', 'In Review', 'Done'];

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

export function Board({
  projectKey,
  sprint,
  me,
  selected,
  onSelect,
  onToggle,
  openKeys,
  starting,
  onStart,
  queued,
  status,
  filter,
}: Props) {
  const done = sprint.cards.filter((c) => c.status === 'Done').length;
  const doneOpen = useDoneOpen(projectKey);
  const waiting = useMaple((s) =>
    s.tabs
      .filter(
        (t) =>
          t.kind === 'card' &&
          t.cardKey !== null &&
          Object.hasOwn(s.statuses, t.id) &&
          s.statuses[t.id].dot === 'waiting',
      )
      .map((t) => t.cardKey)
      .join(','),
  ).split(',');
  const needsYouFirst = (a: { key: string }, b: { key: string }) =>
    Number(waiting.includes(b.key)) - Number(waiting.includes(a.key));

  return (
    <div className={styles.board}>
      <header className={styles.header}>
        <h2>{sprint.name}</h2>
        <span>{`${shortDate(sprint.startDate)} – ${shortDate(sprint.endDate)}`}</span>
        <span>{`${String(done)} of ${String(sprint.cards.length)} done`}</span>
        <div className={styles.filter}>{filter}</div>
        <div className={styles.status}>{status}</div>
      </header>
      <div className={styles.columns} data-done-open={doneOpen.open ? 'true' : 'false'}>
        {COLUMNS.map((column) => {
          const inColumn = sprint.cards.filter((c) => c.status === column);
          const cards = column === 'In Progress' ? inColumn.toSorted(needsYouFirst) : inColumn;
          const title = (
            <>
              {column} <span className={styles.count}>{cards.length}</span>
            </>
          );
          const shown = column !== 'Done' || doneOpen.open;
          return (
            <section key={column} aria-label={column} className={styles.column}>
              <h3>
                {column === 'Done' ? (
                  <button
                    className={styles.toggle}
                    aria-expanded={doneOpen.open}
                    aria-label={doneOpen.open ? 'Collapse Done column' : 'Expand Done column'}
                    onClick={doneOpen.toggle}
                  >
                    {title}
                  </button>
                ) : (
                  title
                )}
              </h3>
              {shown &&
                cards.map((c) => (
                  <CardTile
                    key={c.key}
                    card={c}
                    selected={selected.has(c.key)}
                    onSelect={onSelect}
                    onToggle={column === 'To Do' && !queued.includes(c.key) && !othersCard(c, me) ? onToggle : null}
                    onStart={column === 'To Do' && !openKeys.has(c.key) && !othersCard(c, me) ? onStart : null}
                    starting={starting.has(c.key)}
                    queued={queued}
                  />
                ))}
            </section>
          );
        })}
      </div>
    </div>
  );
}
