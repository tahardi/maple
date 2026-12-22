import { appLogger } from '@main/app/log/log';
import { errorText } from '@shared/errors/errorText';
import type { TabStatus } from '@shared/types/tabs/tabStatus';
import type { RestartedSessions } from '@shared/types/xena/restartedSessions';

const BUSY = new Set(['working', 'waiting']);

function idle(statuses: readonly TabStatus[], tabId: string): boolean {
  const status = statuses.find((s) => s.tabId === tabId);
  return status !== undefined && status.sessionAlive && !BUSY.has(status.dot);
}

export async function restartIdleSessions(
  sessions: { restart: (tabId: string) => Promise<void> },
  statuses: () => readonly TabStatus[],
): Promise<RestartedSessions> {
  const alive = statuses().filter((s) => s.sessionAlive);
  const result: RestartedSessions = { restarted: 0, busy: 0, failed: 0 };
  for (const { tabId } of alive) {
    if (!idle(statuses(), tabId)) {
      result.busy += 1;
      continue;
    }
    try {
      await sessions.restart(tabId);
      result.restarted += 1;
    } catch (err) {
      appLogger.warn('session', 'failed', { operation: 'restartIdleSessions', tabId, error: errorText(err) });
      result.failed += 1;
    }
  }
  return result;
}
