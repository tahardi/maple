import type { TabStatus } from '@shared/types/tabs/tabStatus';
import type { RestartedSessions } from '@shared/types/xena/restartedSessions';

const BUSY = new Set(['working', 'waiting']);

export async function restartIdleSessions(
  sessions: { restart: (tabId: string) => Promise<void> },
  statuses: readonly TabStatus[],
): Promise<RestartedSessions> {
  const alive = statuses.filter((s) => s.sessionAlive);
  const idle = alive.filter((s) => !BUSY.has(s.dot));
  for (const s of idle) {
    await sessions.restart(s.tabId);
  }
  return { restarted: idle.length, busy: alive.length - idle.length };
}
