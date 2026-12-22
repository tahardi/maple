import { appLogger, type Logger } from '@main/app/log/log';
import type { TabState } from '@shared/types/tabs/tabState';
import type { SessionManager } from './SessionManager';
import type { SavedState } from '@main/app/state/state';
import { errorText } from '@shared/errors/errorText';

function reopen(tab: TabState, sessions: SessionManager): TabState {
  if (tab.kind === 'vault') {
    return sessions.openVault(tab.projectKey, tab.sessionId, tab.id);
  }
  if (tab.cardKey === null) {
    return sessions.openPlanner(tab.projectKey, tab.sessionId, tab.id);
  }
  if (tab.review === true) {
    return sessions.openReview(tab.projectKey, tab.cardKey, tab.sessionId, tab.id);
  }
  return sessions.openCard(tab.projectKey, tab.cardKey, tab.sessionId, tab.id);
}

function movedVault(tab: TabState, sessions: SessionManager): TabState {
  const projectKey = sessions.firstProject();
  if (tab.kind !== 'vault' || sessions.hasProject(tab.projectKey) || projectKey === null) {
    return tab;
  }
  return { ...tab, projectKey };
}

export async function restoreTabs(
  saved: SavedState,
  sessions: SessionManager,
  findWt: (key: string) => Promise<string[]>,
  logger: Logger = appLogger,
): Promise<{ restored: number }> {
  let restored = 0;
  const release = sessions.holdSaves();
  try {
    for (const savedTab of saved.tabs) {
      const tab = movedVault(savedTab, sessions);
      const name = tab.cardKey ?? `${tab.projectKey} ${tab.kind}`;
      if (!sessions.hasProject(tab.projectKey)) {
        const reason = `project ${tab.projectKey} is not in config`;
        sessions.keep(tab, reason);
        logger.warn('restore', 'kept', { tab: name, reason });
        continue;
      }
      let opened: TabState;
      try {
        opened = reopen(tab, sessions);
      } catch (err) {
        const reason = errorText(err);
        sessions.keep(tab, reason);
        logger.warn('restore', 'kept', { tab: name, reason });
        continue;
      }
      restored += 1;
      const { cardKey } = tab;
      if (cardKey === null) {
        logger.info('restore', 'restored', { projectKey: tab.projectKey, kind: opened.kind });
        continue;
      }
      logger.info('restore', 'restored', { projectKey: tab.projectKey, cardKey });
      const paths = await findWt(cardKey).catch((err: unknown): string[] => {
        const error = errorText(err);
        logger.warn('worktree', 'failed', { operation: 'findWorktrees', cardKey, error });
        return [];
      });
      if (paths.length === 0) {
        logger.info('worktree', 'gone', { cardKey });
      } else {
        logger.info('worktree', 'found', { cardKey, paths });
        if (sessions.get(opened.id) !== null) {
          sessions.setWorktrees(opened.id, paths);
          if (tab.worktreePath !== null && paths.includes(tab.worktreePath)) {
            sessions.selectWorktree(opened.id, tab.worktreePath);
          }
        }
      }
    }
  } finally {
    release();
  }
  return { restored };
}
