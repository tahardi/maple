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

const MAX_ERROR = 500;

export const NO_WORKTREE =
  'finding no worktree command in the card: rewrite its Workflow with /refine so it has a ' +
  '`git -C <repo> worktree add <worktree> -b <branch> --no-track origin/main` line';

export function promptLine(error: string): string {
  const line = error.replace(/[\s\p{Cc}\p{Cf}]+/gu, ' ');
  return line.length > MAX_ERROR ? `…${line.slice(-MAX_ERROR)}` : line;
}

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
    if (plans.length === 0) {
      throw new Error(NO_WORKTREE);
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
        failures.push(`${plan.path}: ${promptLine(error)}`);
      }
    }
    return failures;
  };
}
