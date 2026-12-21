import type { HookEvent } from '@shared/types/tabs/hookEvent';
import { appLogger, type Logger } from '@main/app/log/log';
import type { SessionManager } from '@main/sessions/SessionManager';
import { resetTime } from './resetTime';

export const RESUME_PROMPT = 'continue';
export const MAX_WAIT_MS = 5 * 60 * 60_000;
const AFTER_RESET_MS = 60_000;

export type LimitResumeDeps = {
  sessions: Pick<SessionManager, 'isAlive' | 'sendPrompt'>;
  retryMs: () => number;
  giveUpMs: () => number;
  logger?: Logger;
};

export class LimitResume {
  private readonly limited = new Set<string>();
  private readonly blindSince = new Map<string, number>();
  private readonly resuming = new Set<string>();
  private timer: NodeJS.Timeout | undefined;
  private readonly log: Logger;

  constructor(private readonly deps: LimitResumeDeps) {
    this.log = deps.logger ?? appLogger;
  }

  hook(e: HookEvent): void {
    if (e.event === 'UserPromptSubmit') {
      this.limited.delete(e.tabId);
      if (!this.resuming.delete(e.tabId)) {
        this.blindSince.delete(e.tabId);
      }
    } else if (e.event === 'Stop') {
      this.blindSince.delete(e.tabId);
    } else if (e.event === 'StopFailure' && e.error === 'rate_limit') {
      this.limited.add(e.tabId);
      this.schedule(e.tabId, e.errorDetails ?? null);
    }
  }

  stop(): void {
    clearTimeout(this.timer);
  }

  private schedule(tabId: string, details: string | null): void {
    const now = Date.now();
    const reset = resetTime(details, new Date(now));
    if (reset !== null) {
      this.blindSince.delete(tabId);
    } else if (!this.blindSince.has(tabId)) {
      this.blindSince.set(tabId, now);
    }
    const retryMs = this.deps.retryMs();
    const wait = reset === null ? retryMs : reset + AFTER_RESET_MS - now;
    const ms = Math.min(Math.max(wait, retryMs), MAX_WAIT_MS);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.resumeAll();
    }, ms);
    this.log.info('session', 'usage limit reached', {
      tabs: [...this.limited],
      resumeAt: new Date(now + ms).toISOString(),
    });
  }

  private resumeAll(): void {
    const now = Date.now();
    const giveUpMs = this.deps.giveUpMs();
    const tabs = [...this.limited];
    this.limited.clear();
    for (const tabId of tabs) {
      const since = this.blindSince.get(tabId);
      if (!this.deps.sessions.isAlive(tabId)) {
        this.blindSince.delete(tabId);
      } else if (since !== undefined && now - since > giveUpMs) {
        this.blindSince.delete(tabId);
        this.log.warn('session', 'gave up after usage limit', { tabId });
      } else {
        this.resuming.add(tabId);
        this.deps.sessions.sendPrompt(tabId, RESUME_PROMPT);
        this.log.info('session', 'resumed after usage limit', { tabId });
      }
    }
  }
}
