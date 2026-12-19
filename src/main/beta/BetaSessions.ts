import { betaPrompt } from '@shared/prompts/betaPrompt';
import { errorText } from '@shared/errors/errorText';
import type { BetaList } from '@shared/types/beta/betaList';
import type { MapleConfig } from '@shared/types/config/mapleConfig';
import type { TabState } from '@shared/types/tabs/tabState';
import { appLogger, type Logger } from '@main/app/log/log';
import { createCardWorktree } from '@main/git/cardWorktree/createCardWorktree';
import { promptLine } from '@main/git/cardWorktree/prepareCardWorktree';
import type { Runner } from '@main/remote/runner';
import type { SessionManager } from '@main/sessions/SessionManager';
import { betaPaths } from './betaPaths';
import { saveBeta, type BetaFile } from './betaFile';

type BetaDeps = {
  sessions: Pick<SessionManager, 'switchBeta'>;
  runner: Runner;
  config: () => MapleConfig;
  home: string;
  dir: string;
  initial: BetaFile;
  uuid: () => string;
  now: () => number;
  logger?: Logger;
};

export class BetaSessions {
  private file: BetaFile;
  private readonly log: Logger;

  constructor(private readonly deps: BetaDeps) {
    this.file = deps.initial;
    this.log = deps.logger ?? appLogger;
  }

  list(): BetaList {
    return { current: this.file.current, sessions: [...this.file.sessions] };
  }

  async open(projectKey: string): Promise<TabState | null> {
    const current = this.file.current;
    return current === null ? null : this.resume(projectKey, current);
  }

  async start(projectKey: string, text: string, ask: string | null = null): Promise<TabState> {
    const name = `Beta: ${text}`;
    const { paths, failures } = await this.prepare();
    const session = { sessionId: this.deps.uuid(), name, startedAt: this.deps.now() };
    const tabId = this.tabId();
    const tab = await this.deps.sessions.switchBeta(projectKey, tabId, {
      sessionId: session.sessionId,
      name,
      resume: false,
      prompt: betaPrompt(name, paths, failures, ask),
    });
    await this.save({ tabId, current: session.sessionId, sessions: [session, ...this.file.sessions] });
    return tab;
  }

  async resume(projectKey: string, sessionId: string): Promise<TabState> {
    const session = this.file.sessions.find((s) => s.sessionId === sessionId);
    if (session === undefined) {
      throw new Error(`resuming beta session: ${sessionId} is not a Beta session`);
    }
    await this.prepare();
    const tabId = this.tabId();
    const tab = await this.deps.sessions.switchBeta(projectKey, tabId, {
      sessionId,
      name: session.name,
      resume: true,
      prompt: null,
    });
    await this.save({ tabId, current: sessionId, sessions: this.file.sessions });
    return tab;
  }

  private async prepare(): Promise<{ paths: string[]; failures: string[] }> {
    const { plans } = betaPaths(this.deps.config().worktreesDir, this.deps.home);
    const failures: string[] = [];
    for (const plan of plans) {
      try {
        if (await createCardWorktree(this.deps.runner, plan, 'origin/beta')) {
          this.log.info('worktree', 'created', { path: plan.path });
        }
      } catch (err) {
        const error = errorText(err);
        this.log.warn('worktree', 'failed', { operation: 'prepareBetaWorktree', path: plan.path, error });
        failures.push(`${plan.path}: ${promptLine(error)}`);
      }
    }
    return { paths: plans.map((plan) => plan.path), failures };
  }

  private tabId(): string {
    const tabId = this.file.tabId ?? this.deps.uuid();
    this.file = { ...this.file, tabId };
    return tabId;
  }

  private async save(change: Pick<BetaFile, 'tabId' | 'current' | 'sessions'>): Promise<void> {
    const next: BetaFile = { ...this.file, ...change };
    await saveBeta(next, this.deps.dir);
    this.file = next;
  }
}
