import { appLogger, type Logger } from '@main/app/log/log';
import type { Runner } from '@main/remote/runner';
import { errorText } from '@shared/errors/errorText';
import { cleanupWorktree } from '../worktreeCleanup/cleanupWorktree';

export async function cleanupReview(
  runner: Runner,
  cardKey: string,
  worktrees: readonly string[],
  logger: Logger = appLogger,
): Promise<void> {
  const suffix = `-${cardKey.toLowerCase()}-review`;
  for (const path of worktrees.filter((worktree) => worktree.endsWith(suffix))) {
    try {
      const result = await cleanupWorktree(runner, path, '@{upstream}');
      if (result.kind === 'removed') {
        logger.info('worktree', `removed review worktree ${path} and branch ${result.branch}`);
      } else {
        logger.info('worktree', `kept review worktree ${path}: ${result.reason}`);
      }
    } catch (err) {
      logger.warn('worktree', `removing review worktree ${path}: ${errorText(err)}`);
    }
  }
}
