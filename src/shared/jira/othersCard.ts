import type { Card } from '../types/jira/card';

export function othersCard(card: Card, me: string | null): boolean {
  return card.assignee !== null && me !== null && card.assignee.accountId !== me;
}
