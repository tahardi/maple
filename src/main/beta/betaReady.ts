import { betaPrompt } from '@shared/prompts/betaPrompt';
import { errorText } from '@shared/errors/errorText';
import type { MapleConfig } from '@shared/types/config/mapleConfig';
import { appLogger, type Logger } from '@main/app/log/log';
import { createCardWorktree } from '@main/git/cardWorktree/createCardWorktree';
import { promptLine } from '@main/git/cardWorktree/prepareCardWorktree';
import type { Runner } from '@main/remote/runner';
import { betaPaths } from './betaPaths';

type ReadyDeps = { runner: Runner; config: () => MapleConfig; home: string; logger?: Logger };

export function betaReady(deps: ReadyDeps): (name: string, ask: string | null) => Promise<string> {
  const log = deps.logger ?? appLogger;
  return async (name, ask) => {
    const { plans } = betaPaths(deps.config().worktreesDir, deps.home);
    const failures: string[] = [];
    for (const plan of plans) {
      try {
        if (await createCardWorktree(deps.runner, plan, 'origin/beta')) {
          log.info('worktree', 'created', { path: plan.path });
        }
      } catch (err) {
        const error = errorText(err);
        log.warn('worktree', 'failed', { operation: 'prepareBetaWorktree', path: plan.path, error });
        failures.push(`${plan.path}: ${promptLine(error)}`);
      }
    }
    return betaPrompt(
      name,
      plans.map((plan) => plan.path),
      failures,
      ask,
    );
  };
}
