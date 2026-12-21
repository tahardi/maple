import type { Card } from '@shared/types/jira/card';
import { NO_EPIC } from './EpicPanel';

export function epicKey(card: Card): string {
  return card.epic?.key ?? NO_EPIC;
}
