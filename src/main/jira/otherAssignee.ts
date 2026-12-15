import type { Card } from '@shared/types/jira/card';
import type { Logger } from '@main/app/log/log';
import { errorText } from '@shared/errors/errorText';
import { othersCard } from '@shared/jira/othersCard';

type OtherAssigneeDeps = {
  getCard: (key: string) => Promise<Card>;
  me: () => Promise<string>;
  logger: Logger;
};

export function otherAssignee(deps: OtherAssigneeDeps): (cardKey: string) => Promise<string | null> {
  return async (cardKey) => {
    try {
      const [card, me] = await Promise.all([deps.getCard(cardKey), deps.me()]);
      return othersCard(card, me) ? (card.assignee?.name ?? null) : null;
    } catch (err) {
      deps.logger.warn('jira', 'failed', { operation: 'otherAssignee', cardKey, error: errorText(err) });
      return null;
    }
  };
}
