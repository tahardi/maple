import type { HookEvent } from '@shared/types/tabs/hookEvent';
import { z } from 'zod';
import { appLogger, type Logger } from '@main/app/log/log';
import { errorText } from '@shared/errors/errorText';
import { FOLLOW_MAX_LINE as MAX_LINE, type Runner } from '@main/remote/runner';
import { SESSION_ID } from '@main/sessions/transcripts/transcripts';

const SHORT = z.string().max(64);

export const eventSchema = z.object({
  tabId: z.string().max(128),
  event: z.enum(['Stop', 'Notification', 'UserPromptSubmit', 'SessionStart', 'StopFailure']),
  notificationType: SHORT.nullable(),
  backgroundTasks: z.array(SHORT).max(50).optional(),
  crons: z.number().optional(),
  sessionId: z.string().regex(SESSION_ID).nullable().optional(),
  source: SHORT.nullable().optional(),
  error: SHORT.nullable().optional(),
  errorDetails: z.string().max(500).nullable().optional(),
});

function parseLine(line: string): HookEvent | null {
  try {
    const parsed = eventSchema.safeParse(JSON.parse(line));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

const WARN_MS = 60_000;

export function followHookEvents(
  runner: Runner,
  path: string,
  isTab: (tabId: string) => boolean,
  lookingUp: (tabId: string) => boolean,
  onEvent: (e: HookEvent) => void,
  logger: Logger = appLogger,
  now: () => number = Date.now,
): () => void {
  const counts = new Map<string, { dropped: number; warnedAt: number }>();

  const drop = (reason: string): void => {
    const count = counts.get(reason) ?? { dropped: 0, warnedAt: -Infinity };
    count.dropped += 1;
    counts.set(reason, count);
    if (now() - count.warnedAt < WARN_MS) {
      return;
    }

    logger.warn('hook', reason, { dropped: count.dropped });
    count.dropped = 0;
    count.warnedAt = now();
  };

  const onLine = (line: string): void => {
    if (line.length > MAX_LINE) {
      drop('dropped');
      return;
    }

    const event = parseLine(line);
    if (event && !isTab(event.tabId)) {
      drop('unknown tab');
    } else if (event?.event === 'Stop' && lookingUp(event.tabId)) {
      drop('busy tab');
    } else if (event) {
      logger.info('hook', 'received', { ...event });
      onEvent(event);
    } else if (line.trim() !== '') {
      drop('malformed');
    }
  };

  try {
    return runner.follow(path, onLine);
  } catch (err) {
    logger.warn('hook', 'failed', { operation: 'follow', error: errorText(err) });
    return () => undefined;
  }
}
