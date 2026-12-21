import type { BacklogGroup } from '@shared/types/jira/backlogGroup';
import type { Card } from '@shared/types/jira/card';
import type { JiraStatus } from '@shared/types/jira/jiraStatus';
import type { Sprint } from '@shared/types/jira/sprint';
import { useState } from 'react';
import { CardRow } from './CardRow';
import { EpicPanel, NO_EPIC, type EpicCount } from './EpicPanel';
import styles from './Backlog.module.css';

type Props = {
  sprint: Sprint | null;
  groups: readonly BacklogGroup[];
  highlighted?: readonly string[];
  queued?: readonly string[];
  picked?: readonly string[];
  onSelect: (key: string) => void;
  onToggle?: (key: string) => void;
};

const STATUSES: readonly JiraStatus[] = ['To Do', 'In Progress', 'In Review', 'Done'];

const epicKey = (card: Card) => card.epic?.key ?? NO_EPIC;

function epicCounts(
  cards: readonly Card[],
  statuses: ReadonlySet<JiraStatus>,
  pickedEpic: string | null,
): readonly EpicCount[] {
  const counts = new Map<string, EpicCount>();
  for (const card of cards) {
    const shown = statuses.has(card.status);
    if (shown || epicKey(card) === pickedEpic) {
      const count = counts.get(epicKey(card))?.count ?? 0;
      counts.set(epicKey(card), { epic: card.epic, count: count + (shown ? 1 : 0) });
    }
  }
  return [...counts.values()].sort((a, b) => {
    if (a.epic === null || b.epic === null) {
      return Number(a.epic === null) - Number(b.epic === null);
    }
    return a.epic.summary.localeCompare(b.epic.summary);
  });
}

export function Backlog({ sprint, groups, highlighted = [], queued = [], picked = [], onSelect, onToggle }: Props) {
  const [lastPicked, setLastPicked] = useState<string | null>(null);
  const [statuses, setStatuses] = useState<ReadonlySet<JiraStatus>>(new Set(['To Do']));
  const sprintCards = sprint?.cards ?? [];
  const backlogCards = groups.flatMap((g) => g.cards);
  const allCards = [...sprintCards, ...backlogCards];
  const pickedEpic = allCards.some((c) => epicKey(c) === lastPicked) ? lastPicked : null;
  const isShown = (card: Card) => statuses.has(card.status) && (pickedEpic === null || epicKey(card) === pickedEpic);
  const inSprint = sprintCards.filter(isShown);
  const inBacklog = backlogCards.filter(isShown);
  const toggleStatus = (status: JiraStatus) => {
    const next = new Set(statuses);
    if (!next.delete(status)) {
      next.add(status);
    }
    setStatuses(next);
  };
  const row = (card: Card, toggle?: (key: string) => void) => (
    <CardRow
      key={card.key}
      card={card}
      highlighted={highlighted.includes(card.key)}
      queuedPlace={queued.includes(card.key) ? queued.indexOf(card.key) + 1 : null}
      picked={picked.includes(card.key)}
      onSelect={onSelect}
      onToggle={toggle}
    />
  );

  return (
    <div className={styles.view}>
      <EpicPanel
        epics={epicCounts(allCards, statuses, pickedEpic)}
        total={allCards.filter((c) => statuses.has(c.status)).length}
        picked={pickedEpic}
        onPick={setLastPicked}
      />
      <div className={styles.lists}>
        <fieldset className={styles.statuses}>
          <legend>Show</legend>
          {STATUSES.map((status) => (
            <label key={status} className={styles.status}>
              <input
                type="checkbox"
                checked={statuses.has(status)}
                onChange={() => {
                  toggleStatus(status);
                }}
              />
              {status}
            </label>
          ))}
        </fieldset>
        {sprint && (
          <section aria-label={sprint.name} className={styles.block}>
            <h3 className={styles.heading}>
              {sprint.name}{' '}
              <span
                className={styles.count}
              >{`${String(inSprint.length)} ${inSprint.length === 1 ? 'card' : 'cards'}`}</span>
            </h3>
            {inSprint.length === 0 ? (
              <p className={styles.empty}>No sprint cards here</p>
            ) : (
              <ul className={styles.list}>{inSprint.map((card) => row(card))}</ul>
            )}
          </section>
        )}
        <section aria-label="Backlog" className={styles.block}>
          <h3 className={styles.heading}>{`Backlog (${String(inBacklog.length)})`}</h3>
          {inBacklog.length === 0 ? (
            <p className={styles.empty}>Nothing in the backlog</p>
          ) : (
            <ul className={styles.list}>{inBacklog.map((card) => row(card, onToggle))}</ul>
          )}
        </section>
      </div>
    </div>
  );
}
