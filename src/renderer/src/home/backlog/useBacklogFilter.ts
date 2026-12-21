import type { Card } from '@shared/types/jira/card';
import type { JiraStatus } from '@shared/types/jira/jiraStatus';
import { useState } from 'react';
import { epicKey } from './epicKey';

export type BacklogFilter = {
  epic: string | null;
  pickEpic: (epic: string | null) => void;
  statuses: ReadonlySet<JiraStatus>;
  toggleStatus: (status: JiraStatus) => void;
  isShown: (card: Card) => boolean;
};

export function useBacklogFilter(cards: readonly Card[]): BacklogFilter {
  const [picked, setPicked] = useState<string | null>(null);
  const [statuses, setStatuses] = useState<ReadonlySet<JiraStatus>>(new Set(['To Do']));
  const epic = cards.some((c) => epicKey(c) === picked) ? picked : null;

  const toggleStatus = (status: JiraStatus) => {
    const next = new Set(statuses);
    if (!next.delete(status)) {
      next.add(status);
    }
    setStatuses(next);
  };

  return {
    epic,
    pickEpic: setPicked,
    statuses,
    toggleStatus,
    isShown: (card) => statuses.has(card.status) && (epic === null || epicKey(card) === epic),
  };
}
