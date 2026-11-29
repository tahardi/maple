import type { HookEvent } from '@shared/types/tabs/hookEvent';
import { z } from 'zod';
import { appLogger, type Logger } from '@main/app/log/log';
import type { Runner } from '@main/remote/runner';

const MAX_LINE = 64 * 1024;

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

export function followHookEvents(
  runner: Runner,
  path: string,
  onEvent: (e: HookEvent) => void,
  logger: Logger = appLogger,
): () => void {
  return runner.follow(path, (line) => {
    if (line.length > MAX_LINE) {
      logger.warn('hook', 'dropped', { bytes: line.length });
      return;
    }

    const event = parseLine(line);
    if (event) {
      logger.info('hook', 'received', { ...event });
      onEvent(event);
    } else if (line.trim() !== '') {
      logger.warn('hook', 'malformed', { line: line.slice(0, 200) });
    }
  });
}
