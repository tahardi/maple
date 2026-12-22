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

export const STATUSES: readonly JiraStatus[] = ['To Do', 'In Progress', 'In Review', 'Done'];

const epicStorageKey = (projectKey: string) => `maple.backlogEpic.${projectKey}`;
const statusesStorageKey = (projectKey: string) => `maple.backlogStatuses.${projectKey}`;

function loadEpic(projectKey: string): string | null {
  try {
    return localStorage.getItem(epicStorageKey(projectKey));
  } catch {
    return null;
  }
}

function loadStatuses(projectKey: string): ReadonlySet<JiraStatus> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(statusesStorageKey(projectKey)) ?? '');
    if (Array.isArray(saved)) {
      return new Set(STATUSES.filter((s) => saved.includes(s)));
    }
  } catch {
    return new Set(['To Do']);
  }
  return new Set(['To Do']);
}

function save(write: () => void) {
  try {
    write();
  } catch {
    return;
  }
}

export function useBacklogFilter(projectKey: string, cards: readonly Card[]): BacklogFilter {
  const [picked, setPicked] = useState(() => loadEpic(projectKey));
  const [statuses, setStatuses] = useState(() => loadStatuses(projectKey));
  const epic = cards.some((c) => epicKey(c) === picked) ? picked : null;

  const pickEpic = (next: string | null) => {
    setPicked(next);
    save(() => {
      if (next === null) {
        localStorage.removeItem(epicStorageKey(projectKey));
      } else {
        localStorage.setItem(epicStorageKey(projectKey), next);
      }
    });
  };

  const toggleStatus = (status: JiraStatus) => {
    const next = new Set(STATUSES.filter((s) => (s === status ? !statuses.has(s) : statuses.has(s))));
    setStatuses(next);
    save(() => {
      localStorage.setItem(statusesStorageKey(projectKey), JSON.stringify([...next]));
    });
  };

  return {
    epic,
    pickEpic,
    statuses,
    toggleStatus,
    isShown: (card) => statuses.has(card.status) && (epic === null || epicKey(card) === epic),
  };
}
