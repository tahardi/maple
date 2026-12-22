import { vibePrompt } from '@shared/prompts/vibePrompt';
import { errorText } from '@shared/errors/errorText';
import type { MapleConfig } from '@shared/types/config/mapleConfig';
import { appLogger, type Logger } from '@main/app/log/log';
import { createCardWorktree } from '@main/git/cardWorktree/createCardWorktree';
import { promptLine } from '@main/git/cardWorktree/prepareCardWorktree';
import type { Runner } from '@main/remote/runner';
import type { ReadySession } from '@main/sessionList/readySession';
import { vibePaths } from './vibePaths';

type ReadyDeps = { runner: Runner; config: () => MapleConfig; home: string; logger?: Logger };

export function vibeReady(deps: ReadyDeps): (session: ReadySession, ask: string | null) => Promise<string> {
  const log = deps.logger ?? appLogger;
  return async ({ sessionId, name }, ask) => {
    const { plans } = vibePaths(deps.config().worktreesDir, deps.home, sessionId);
    const failures: string[] = [];
    for (const plan of plans) {
      try {
        if (await createCardWorktree(deps.runner, plan, 'origin/vibe')) {
          log.info('worktree', 'created', { path: plan.path });
        }
      } catch (err) {
        const error = errorText(err);
        log.warn('worktree', 'failed', { operation: 'prepareVibeWorktree', path: plan.path, error });
        failures.push(`${plan.path}: ${promptLine(error)}`);
      }
    }
    return vibePrompt(
      name,
      plans.map((plan) => plan.path),
      failures,
      ask,
    );
  };
}
