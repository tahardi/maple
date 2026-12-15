import type { Card } from '@shared/types/jira/card';
import { othersCard } from '@shared/jira/othersCard';

export function readyToStart(cards: readonly Card[], openKeys: ReadonlySet<string>, me: string | null): string[] {
  return cards
    .filter(
      (c) =>
        c.status === 'To Do' &&
        c.blockedBy.every((b) => b.status === 'Done') &&
        !c.labels.includes('needs-taylor') &&
        !openKeys.has(c.key) &&
        !othersCard(c, me),
    )
    .map((c) => c.key);
}
