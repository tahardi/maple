import type { Logger } from '@main/app/log/log';
import type { Runner } from '@main/remote/runner';
import { errorText } from '@shared/errors/errorText';
import type { Card } from '@shared/types/jira/card';
import { createCardWorktree } from './createCardWorktree';
import { worktreePlan } from './worktreePlan';

type PrepareDeps = {
  getCard: (key: string) => Promise<Card>;
  runner: Runner;
  home: string;
  worktreesDir: () => string;
  logger: Logger;
};

export function prepareCardWorktree(deps: PrepareDeps): (cardKey: string) => Promise<void> {
  return async (cardKey) => {
    try {
      const card = await deps.getCard(cardKey);
      const plan = worktreePlan(card.descriptionMd, deps.home, deps.worktreesDir(), cardKey);
      if (plan === null) {
        return;
      }
      if (await createCardWorktree(deps.runner, plan)) {
        deps.logger.info('worktree', 'created', { cardKey, path: plan.path });
      }
    } catch (err) {
      deps.logger.warn('worktree', 'failed', { operation: 'prepareCardWorktree', cardKey, error: errorText(err) });
    }
  };
}
