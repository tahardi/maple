import type { HookEvent } from '@shared/types/tabs/hookEvent';
import { z } from 'zod';
import { appLogger, type Logger } from '@main/app/log/log';
import { errorText } from '@shared/errors/errorText';
import { FOLLOW_MAX_LINE as MAX_LINE, type Runner } from '@main/remote/runner';

export const eventSchema = z.object({
  tabId: z.string(),
  event: z.enum(['Stop', 'Notification', 'UserPromptSubmit', 'SessionStart']),
  notificationType: z.string().nullable(),
  backgroundTasks: z.array(z.string()).optional(),
  crons: z.number().optional(),
  sessionId: z.string().nullable().optional(),
  source: z.string().nullable().optional(),
});

function parseLine(line: string): HookEvent | null {
  try {
    const parsed = eventSchema.safeParse(JSON.parse(line));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

const UNKNOWN_WARN_MS = 60_000;

export function followHookEvents(
  runner: Runner,
  path: string,
  isTab: (tabId: string) => boolean,
  onEvent: (e: HookEvent) => void,
  logger: Logger = appLogger,
  now: () => number = Date.now,
): () => void {
  let unknown = 0;
  let warnedAt = -Infinity;

  const dropUnknown = (): void => {
    unknown += 1;
    if (now() - warnedAt < UNKNOWN_WARN_MS) {
      return;
    }

    logger.warn('hook', 'unknown tab', { dropped: unknown });
    unknown = 0;
    warnedAt = now();
  };

  const onLine = (line: string): void => {
    if (line.length > MAX_LINE) {
      logger.warn('hook', 'dropped', { bytes: line.length });
      return;
    }

    const event = parseLine(line);
    if (event && !isTab(event.tabId)) {
      dropUnknown();
    } else if (event) {
      logger.info('hook', 'received', { ...event });
      onEvent(event);
    } else if (line.trim() !== '') {
      logger.warn('hook', 'malformed', { line: line.slice(0, 200) });
    }
  };

  try {
    return runner.follow(path, onLine);
  } catch (err) {
    logger.warn('hook', 'failed', { operation: 'follow', error: errorText(err) });
    return () => undefined;
  }
}
