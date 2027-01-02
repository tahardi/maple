import { z } from 'zod';
import type { CloseResult } from '@shared/types/tabs/closeResult';
import { appLogger, logFailure, type Logger } from '@main/app/log/log';
import { sessionCost } from '@main/sessions/transcripts/sessionCost';
import { projectsDir } from '@main/sessions/transcripts/transcripts';
import { setActiveSession } from '@main/vault/activeSession';
import { currentVaults } from '@main/vault/anchorhold/vaultCatalog';
import type { IpcDeps } from './index';
import { emit } from './emit';
import { cleanupReview } from '@main/git/reviewWorktree/cleanupReview';
import { closeNeedsConfirm } from '@main/sessions/closeNeedsConfirm';
import { cardKeyArg, projectKeyArg, tabIdArg } from './args';
import { errorText } from '@shared/errors/errorText';
import { handle } from './handle';
import { on } from './on';
import { SESSION_ID } from '@main/sessions/transcripts/transcripts';

const listKindArg = z.enum(['vibe', 'general']);

const sessionTextArg = z
  .string()
  .trim()
  .min(1)
  .max(60)
  .regex(/^[^\p{Cc}]+$/u);

export function registerTabs(
  { sessions, terminals, status, window, setActiveTab, startQueue, startReview, runner, home, lists }: IpcDeps,
  logger: Logger = appLogger,
  costOf: typeof sessionCost = sessionCost,
): void {
  const logged = <T>(operation: string, args: string[], run: () => T): T =>
    logFailure(logger, 'session', { operation, args }, run);
  handle('tabs', 'list', z.tuple([]), () => sessions.list());
  handle('tabs', 'startCard', z.tuple([projectKeyArg, cardKeyArg]), (projectKey, cardKey) =>
    logged('tabs:startCard', [projectKey, cardKey], () => startQueue.add(projectKey, cardKey)),
  );
  handle('tabs', 'openCard', z.tuple([projectKeyArg, cardKeyArg]), (projectKey, cardKey) =>
    logged('tabs:openCard', [projectKey, cardKey], () => sessions.openCard(projectKey, cardKey, null)),
  );
  handle('tabs', 'reviewCard', z.tuple([projectKeyArg, cardKeyArg]), (projectKey, cardKey) =>
    logged('tabs:reviewCard', [projectKey, cardKey], () => startReview(projectKey, cardKey)),
  );
  handle('tabs', 'openPlanner', z.tuple([projectKeyArg]), (projectKey) =>
    logged('tabs:openPlanner', [projectKey], () => sessions.openPlanner(projectKey, null)),
  );
  handle('tabs', 'openVault', z.tuple([projectKeyArg]), (projectKey) =>
    logged('tabs:openVault', [projectKey], async () => {
      await currentVaults().catch(() => undefined);
      return sessions.openVault(projectKey, null);
    }),
  );
  handle('tabs', 'openList', z.tuple([listKindArg, projectKeyArg]), (kind, projectKey) =>
    logged('tabs:openList', [kind, projectKey], () => lists[kind].open(projectKey)),
  );
  handle('tabs', 'startListed', z.tuple([listKindArg, projectKeyArg, sessionTextArg]), (kind, projectKey, text) =>
    logged('tabs:startListed', [kind, projectKey, text], () => lists[kind].start(projectKey, text)),
  );
  handle(
    'tabs',
    'resumeListed',
    z.tuple([listKindArg, projectKeyArg, z.string().regex(SESSION_ID)]),
    (kind, projectKey, sessionId) =>
      logged('tabs:resumeListed', [kind, projectKey, sessionId], () => lists[kind].resume(projectKey, sessionId)),
  );
  handle('tabs', 'sessionList', z.tuple([listKindArg]), (kind) => lists[kind].list());
  handle('tabs', 'close', z.tuple([tabIdArg, z.boolean()]), async (tabId, force): Promise<CloseResult> => {
    if (closeNeedsConfirm(status.statuses(), tabId, force)) {
      return { closed: false, needsConfirm: true };
    }
    const tab = sessions.get(tabId);
    await sessions.close(tabId);
    terminals.closeTab(tabId);
    for (const list of Object.values(lists)) {
      await list.closed(tabId).catch((err: unknown) => {
        logger.warn('session', 'failed', { operation: 'recordClosedSession', tabId, error: errorText(err) });
      });
    }
    if (tab?.review === true && tab.cardKey !== null) {
      void cleanupReview(runner, tab.cardKey, tab.worktreePaths, logger);
    }
    return { closed: true, needsConfirm: false };
  });
  handle('tabs', 'resume', z.tuple([tabIdArg]), (tabId) => {
    logged('tabs:resume', [tabId], () => {
      sessions.resume(tabId);
    });
  });
  handle('tabs', 'startFresh', z.tuple([tabIdArg]), (tabId) =>
    logged('tabs:startFresh', [tabId], () => sessions.startFresh(tabId)),
  );
  handle('tabs', 'selectWorktree', z.tuple([tabIdArg, z.string().min(1).max(4096)]), (tabId, path) => {
    logged('tabs:selectWorktree', [tabId, path], () => {
      sessions.selectWorktree(tabId, path);
    });
  });
  on('tabs', 'markRead', z.tuple([tabIdArg]), (tabId) => {
    status.markRead(tabId);
  });
  on('tabs', 'markUnread', z.tuple([tabIdArg, z.boolean()]), (tabId, shown) => {
    status.markUnread(tabId, shown);
  });
  on('tabs', 'setActive', z.tuple([tabIdArg.nullable()]), (tabId) => {
    setActiveTab(tabId);

    const sessionId = tabId === null ? null : (sessions.get(tabId)?.sessionId ?? null);
    logFailure(logger, 'vault', { operation: 'setActiveSession', args: [sessionId ?? 'none'] }, () =>
      setActiveSession(sessionId),
    ).catch(() => undefined);
  });
  handle('tabs', 'cost', z.tuple([tabIdArg]), (tabId) =>
    logged('tabs:cost', [tabId], () => {
      const tab = sessions.get(tabId);
      return tab ? costOf(runner, tab.sessionId, projectsDir(home)) : null;
    }),
  );
  handle('tabs', 'startQueue', z.tuple([]), () => startQueue.state());
  handle('tabs', 'unqueue', z.tuple([cardKeyArg]), (cardKey) => {
    startQueue.remove(cardKey);
  });
  handle('tabs', 'moveQueued', z.tuple([cardKeyArg, z.number().int().nonnegative()]), (cardKey, index) => {
    startQueue.move(cardKey, index);
  });
  handle('tabs', 'statuses', z.tuple([]), () => status.statuses());
  status.on('status', (s) => {
    emit(window(), 'tabs', 'onStatus', s);
  });
  sessions.on('changed', (tabs) => {
    emit(window(), 'tabs', 'onChanged', tabs);
  });
  startQueue.on('changed', (state) => {
    emit(window(), 'tabs', 'onQueue', state);
  });
}
