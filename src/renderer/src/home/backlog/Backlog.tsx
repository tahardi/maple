import type { BacklogGroup } from '@shared/types/jira/backlogGroup';
import type { Card } from '@shared/types/jira/card';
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

function epicCounts(cards: readonly Card[]): EpicCount[] {
  const counts = new Map<string, EpicCount>();
  for (const card of cards) {
    const key = card.epic?.key ?? NO_EPIC;
    const now = counts.get(key);
    counts.set(key, { epic: card.epic, count: (now?.count ?? 0) + 1 });
  }
  return [...counts.values()].sort((a, b) =>
    a.epic === null ? 1 : b.epic === null ? -1 : a.epic.summary.localeCompare(b.epic.summary),
  );
}

export function Backlog({ sprint, groups, highlighted = [], queued = [], picked = [], onSelect, onToggle }: Props) {
  const [epic, setEpic] = useState<string | null>(null);
  const sprintCards = sprint?.cards ?? [];
  const backlogCards = groups.flatMap((g) => g.cards);
  const shown = (card: Card) => epic === null || (card.epic?.key ?? NO_EPIC) === epic;
  const inSprint = sprintCards.filter(shown);
  const inBacklog = backlogCards.filter(shown);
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
        epics={epicCounts([...sprintCards, ...backlogCards])}
        total={sprintCards.length + backlogCards.length}
        picked={epic}
        onPick={setEpic}
      />
      <div className={styles.lists}>
        {sprint && (
          <section aria-label={sprint.name} className={styles.block}>
            <h3 className={styles.heading}>
              {sprint.name} <span className={styles.count}>{`${String(inSprint.length)} cards`}</span>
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
