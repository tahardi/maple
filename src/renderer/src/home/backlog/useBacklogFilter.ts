import type { JiraStatus } from '@shared/types/jira/jiraStatus';
import { useState } from 'react';

export const STATUSES: readonly JiraStatus[] = ['To Do', 'In Progress', 'In Review', 'Done'];

const epicKey = (projectKey: string) => `maple.backlogEpic.${projectKey}`;
const statusesKey = (projectKey: string) => `maple.backlogStatuses.${projectKey}`;

function loadEpic(projectKey: string): string | null {
  try {
    return localStorage.getItem(epicKey(projectKey));
  } catch {
    return null;
  }
}

function loadStatuses(projectKey: string): ReadonlySet<JiraStatus> {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(statusesKey(projectKey)) ?? '');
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

export function useBacklogFilter(projectKey: string): {
  epic: string | null;
  pickEpic: (epic: string | null) => void;
  statuses: ReadonlySet<JiraStatus>;
  toggleStatus: (status: JiraStatus) => void;
} {
  const [epic, setEpic] = useState(() => loadEpic(projectKey));
  const [statuses, setStatuses] = useState(() => loadStatuses(projectKey));

  const pickEpic = (next: string | null) => {
    setEpic(next);
    save(() => {
      if (next === null) {
        localStorage.removeItem(epicKey(projectKey));
      } else {
        localStorage.setItem(epicKey(projectKey), next);
      }
    });
  };

  const toggleStatus = (status: JiraStatus) => {
    const next = new Set(statuses);
    if (!next.delete(status)) {
      next.add(status);
    }
    setStatuses(next);
    save(() => {
      localStorage.setItem(statusesKey(projectKey), JSON.stringify(STATUSES.filter((s) => next.has(s))));
    });
  };

  return { epic, pickEpic, statuses, toggleStatus };
}
