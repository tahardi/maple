import type { Assignee } from '@shared/types/jira/assignee';
import type { Card } from '@shared/types/jira/card';
import { useEffect, useState } from 'react';

const storageKey = (projectKey: string) => `maple.assignee.${projectKey}`;

function load(projectKey: string): string {
  try {
    return localStorage.getItem(storageKey(projectKey)) ?? 'everyone';
  } catch {
    return 'everyone';
  }
}

export function useAssigneeFilter(
  projectKey: string,
  cards: readonly Card[],
): { pick: string; options: readonly Assignee[]; setPick: (pick: string) => void; shown: readonly Card[] } {
  const [saved, setSaved] = useState(() => load(projectKey));
  const [people, setPeople] = useState<{ projectKey: string; list: readonly Assignee[] } | null>(null);

  useEffect(() => {
    let live = true;
    void window.maple.jira.people(projectKey).then((fetched) => {
      if (live) {
        setPeople({ projectKey, list: fetched.data ?? [] });
      }
    });
    return () => {
      live = false;
    };
  }, [projectKey]);

  const byId = new Map<string, Assignee>();
  const known = people?.projectKey === projectKey ? people.list : [];
  for (const person of [...known, ...cards.flatMap((c) => c.assignee ?? [])]) {
    if (!byId.has(person.accountId)) {
      byId.set(person.accountId, person);
    }
  }
  const options = [...byId.values()].sort((a, b) => a.name.localeCompare(b.name));
  const pick = saved === 'everyone' || saved === 'unassigned' || byId.has(saved) ? saved : 'everyone';
  const shown =
    pick === 'everyone'
      ? cards
      : cards.filter((c) => (pick === 'unassigned' ? c.assignee === null : c.assignee?.accountId === pick));

  const setPick = (next: string) => {
    setSaved(next);
    try {
      localStorage.setItem(storageKey(projectKey), next);
    } catch {
      return;
    }
  };

  return { pick, options, setPick, shown };
}
