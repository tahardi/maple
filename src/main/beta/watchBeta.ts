import type { Runner } from '@main/app/preflight';
import { appLogger, type Logger } from '@main/app/log/log';
import { errorText } from '@shared/errors/errorText';
import type { BetaMoves } from '@shared/types/app/betaMoves';
import { betaAhead } from './betaAhead';
import { DOTCLAUDE_REPO, MAPLE_REPO } from './betaRepos';

export const BETA_POLL_MS = 60_000;

export type WatchBetaDeps = {
  run: Runner;
  mapleSha: string;
  dotclaudeCommit: (() => Promise<string | null>) | null;
  head?: string;
  logger?: Logger;
};

async function check(deps: WatchBetaDeps): Promise<BetaMoves> {
  const { run, mapleSha, dotclaudeCommit, head } = deps;
  const maple = mapleSha === 'unknown' ? Promise.resolve(0) : betaAhead(run, MAPLE_REPO, mapleSha, head);
  const dotclaude =
    dotclaudeCommit === null
      ? Promise.resolve(0)
      : dotclaudeCommit().then((base) => betaAhead(run, DOTCLAUDE_REPO, base ?? 'main', head));
  const [m, d] = await Promise.all([maple, dotclaude]);
  return { maple: m, dotclaude: d };
}

export function watchBeta(
  deps: WatchBetaDeps,
  onMoves: (m: BetaMoves) => void,
  intervalMs: number = BETA_POLL_MS,
): () => void {
  const logger = deps.logger ?? appLogger;
  let running: Promise<void> | null = null;

  const tick = (): void => {
    if (running !== null) {
      return;
    }

    running = check(deps)
      .then(onMoves)
      .catch((err: unknown) => {
        logger.warn('app', 'failed', { operation: 'watchBeta', error: errorText(err) });
      })
      .finally(() => {
        running = null;
      });
  };

  tick();
  const timer = setInterval(tick, intervalMs);
  return () => {
    clearInterval(timer);
  };
}
