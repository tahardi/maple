import type { ListKind } from '@shared/types/sessionList/listKind';
import type { ListedSession } from '@shared/types/sessionList/listedSession';
import type { SessionList } from '@shared/types/sessionList/sessionList';
import type { TabState } from '@shared/types/tabs/tabState';
import { errorText } from '@shared/errors/errorText';
import { appLogger, type Logger } from '@main/app/log/log';
import type { SessionManager } from '@main/sessions/SessionManager';
import type { ReadySession } from './readySession';
import { saveSessionList, type SessionListFile } from './sessionListFile';

type ListDeps = {
  kind: ListKind;
  file: string;
  label: string;
  name: (text: string) => string;
  ready: (session: ReadySession, ask: string | null) => Promise<string | null>;
  keepMs: number | null;
  sessions: Pick<SessionManager, 'openListed'>;
  dir: string;
  initial: SessionListFile;
  uuid: () => string;
  now: () => number;
  logger?: Logger;
};

export class ListedSessions {
  private file: SessionListFile;
  private saving: Promise<void> = Promise.resolve();
  private readonly log: Logger;

  constructor(private readonly deps: ListDeps) {
    this.file = deps.initial;
    this.log = deps.logger ?? appLogger;
  }

  get kind(): ListKind {
    return this.deps.kind;
  }

  list(): SessionList {
    return { current: this.file.current, sessions: this.kept(this.file.sessions) };
  }

  async open(projectKey: string): Promise<TabState | null> {
    let shown: TabState | null = null;
    for (const session of this.file.sessions) {
      if (session.tabId === null) {
        continue;
      }
      try {
        const tab = await this.launch(projectKey, session, session.tabId, true, null);
        if (shown === null || session.sessionId === this.file.current) {
          shown = tab;
        }
      } catch (err) {
        this.log.warn('session', 'failed', {
          operation: `reopening ${this.deps.label} session`,
          sessionId: session.sessionId,
          error: errorText(err),
        });
      }
    }
    return shown;
  }

  async start(projectKey: string, text: string, ask: string | null = null): Promise<TabState> {
    const name = this.deps.name(text);
    const tabId = this.deps.uuid();
    const sessionId = this.deps.uuid();
    const prompt = await this.deps.ready({ sessionId, name }, ask);
    const session: ListedSession = {
      sessionId,
      name,
      startedAt: this.deps.now(),
      tabId,
      closedAt: null,
    };
    const tab = await this.launch(projectKey, session, tabId, false, prompt);
    await this.save((file) => ({ current: session.sessionId, sessions: [session, ...file.sessions] }));
    return tab;
  }

  async resume(projectKey: string, sessionId: string): Promise<TabState> {
    const session = this.file.sessions.find((s) => s.sessionId === sessionId);
    if (session === undefined) {
      throw new Error(`resuming ${this.deps.label} session: ${sessionId} is not a ${this.deps.label} session`);
    }
    await this.deps.ready(session, null);
    const tabId = session.tabId ?? this.deps.uuid();
    const tab = await this.launch(projectKey, session, tabId, true, null);
    const opened = { ...session, tabId, closedAt: null };
    await this.save((file) => ({
      current: sessionId,
      sessions: file.sessions.map((s) => (s.sessionId === sessionId ? opened : s)),
    }));
    return tab;
  }

  async closed(tabId: string): Promise<void> {
    const now = this.deps.now();
    await this.save((file) =>
      file.sessions.some((s) => s.tabId === tabId)
        ? {
            current: file.current,
            sessions: file.sessions.map((s) => (s.tabId === tabId ? { ...s, tabId: null, closedAt: now } : s)),
          }
        : null,
    );
  }

  private launch(
    projectKey: string,
    session: ListedSession,
    tabId: string,
    resume: boolean,
    prompt: string | null,
  ): Promise<TabState> {
    return this.deps.sessions.openListed(projectKey, tabId, this.deps.kind, {
      sessionId: session.sessionId,
      name: session.name,
      resume,
      prompt,
    });
  }

  private kept(sessions: readonly ListedSession[]): ListedSession[] {
    const { keepMs } = this.deps;
    if (keepMs === null) {
      return [...sessions];
    }
    const since = this.deps.now() - keepMs;
    return sessions.filter((s) => s.closedAt === null || s.closedAt >= since);
  }

  private save(change: (file: SessionList) => SessionList | null): Promise<void> {
    const run = this.saving.then(async () => {
      const changed = change(this.file);
      if (changed === null) {
        return;
      }
      const { current, sessions } = changed;
      const next: SessionListFile = { version: 1, current, sessions: this.kept(sessions) };
      await saveSessionList(this.deps.file, next, this.deps.dir);
      this.file = next;
    });
    this.saving = run.catch(() => undefined);
    return run;
  }
}
