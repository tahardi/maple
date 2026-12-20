import type { Logger } from '@main/app/log/log';
import { watchWorktree } from '@main/git/worktreeWatcher';
import { errorText } from '@shared/errors/errorText';

export function vaultWatcher(onChange: () => void, logger: Logger): (dirs: readonly string[]) => void {
  const watchers = new Map<string, () => void>();
  return (dirs) => {
    for (const [dir, stop] of watchers) {
      if (!dirs.includes(dir)) {
        stop();
        watchers.delete(dir);
      }
    }
    for (const dir of dirs.filter((d) => !watchers.has(d))) {
      try {
        watchers.set(dir, watchWorktree(dir, onChange));
      } catch (err) {
        logger.warn('vault', 'failed', { operation: 'watchWorktree', args: [dir], error: errorText(err) });
      }
    }
  };
}
