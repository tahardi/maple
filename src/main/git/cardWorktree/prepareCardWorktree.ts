import type { Logger } from '@main/app/log/log';
import type { Runner } from '@main/remote/runner';
import { errorText } from '@shared/errors/errorText';
import type { Card } from '@shared/types/jira/card';
import { createCardWorktree } from './createCardWorktree';
import { worktreePlans, type WorktreePlan } from './worktreePlan';

type PrepareDeps = {
  getCard: (key: string) => Promise<Card>;
  runner: Runner;
  home: string;
  worktreesDir: () => string;
  logger: Logger;
};

export function prepareCardWorktree(deps: PrepareDeps): (cardKey: string) => Promise<string[]> {
  return async (cardKey) => {
    const operation = 'prepareCardWorktree';
    let plans: WorktreePlan[];
    try {
      const card = await deps.getCard(cardKey);
      plans = worktreePlans(card.descriptionMd, deps.home, deps.worktreesDir(), cardKey);
    } catch (err) {
      deps.logger.warn('worktree', 'failed', { operation, cardKey, error: errorText(err) });
      return [];
    }
    const failures: string[] = [];
    for (const plan of plans) {
      try {
        if (await createCardWorktree(deps.runner, plan)) {
          deps.logger.info('worktree', 'created', { cardKey, path: plan.path });
        }
      } catch (err) {
        const error = errorText(err);
        deps.logger.warn('worktree', 'failed', { operation, cardKey, path: plan.path, error });
        failures.push(`${plan.path}: ${error.replace(/\s+/g, ' ')}`);
      }
    }
    return failures;
  };
}
