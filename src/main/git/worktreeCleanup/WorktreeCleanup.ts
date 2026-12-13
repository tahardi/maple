import { errorText } from '@shared/errors/errorText';
import { tabWorktrees } from '@shared/worktree/tabWorktrees';
import type { Fetched } from '@shared/types/app/fetched';
import type { PrInfo } from '@shared/types/github/prInfo';
import type { TabState } from '@shared/types/tabs/tabState';
import { appLogger, type Logger } from '@main/app/log/log';
import type { Runner } from '@main/remote/runner';
import type { SessionManager } from '@main/sessions/SessionManager';
import type { StatusEngine } from '@main/sessions/StatusEngine';
import { withTimeout } from '@main/util/withTimeout';
import { cleanupWorktree } from './cleanupWorktree';

export const POLL_MS = 120_000;
export const LOOKUP_TIMEOUT_MS = 30_000;

export type WorktreeCleanupDeps = {
  sessions: SessionManager;
  status: StatusEngine;
  pr: (tabId: string, worktree: string) => Promise<Fetched<PrInfo>>;
  runner: Runner;
  logger?: Logger;
};

export class WorktreeCleanup {
  private readonly tried = new Map<string, string>();
  private readonly log: Logger;
  private running = false;

  constructor(private readonly deps: WorktreeCleanupDeps) {
    this.log = deps.logger ?? appLogger;
    deps.status.on('status', (s, prev) => {
      if (s.dot === 'merged' && prev !== 'merged') {
        void this.check();
      }
    });
  }

  start(): () => void {
    void this.check();
    const timer = setInterval(() => void this.check(), POLL_MS);
    return () => {
      clearInterval(timer);
    };
  }

  async check(): Promise<void> {
    if (this.running) {
      return;
    }
    this.running = true;
    try {
      const merged = new Set(
        this.deps.status
          .statuses()
          .filter((s) => s.dot === 'merged')
          .map((s) => s.tabId),
      );
      for (const tab of this.deps.sessions.list()) {
        if (tab.kind === 'card' && merged.has(tab.id)) {
          await this.checkTab(tab);
        }
      }
    } finally {
      this.running = false;
    }
  }

  private async checkTab(tab: TabState): Promise<void> {
    for (const worktree of tabWorktrees(tab)) {
      const data = await this.lookup(tab.id, worktree);
      if (data === null || (data.state !== 'MERGED' && data.state !== 'CLOSED')) {
        continue;
      }
      if (this.tried.get(worktree) === data.headSha) {
        continue;
      }
      this.tried.set(worktree, data.headSha);
      await this.clean(worktree, data.headSha);
    }
  }

  private async lookup(tabId: string, worktree: string): Promise<PrInfo | null> {
    try {
      const { data, error } = await withTimeout(this.deps.pr(tabId, worktree), LOOKUP_TIMEOUT_MS);
      if (error !== null) {
        throw new Error(error);
      }
      return data;
    } catch (err) {
      this.log.warn('worktree', `looking up PR for ${worktree}: ${errorText(err)}`);
      return null;
    }
  }

  private async clean(worktree: string, prHeadSha: string): Promise<void> {
    try {
      const result = await cleanupWorktree(this.deps.runner, worktree, prHeadSha);
      if (result.kind === 'removed') {
        this.log.info('worktree', `removed worktree ${worktree} and branch ${result.branch}`);
      } else {
        this.log.warn('worktree', `leaving worktree ${worktree}: ${result.reason}`);
      }
    } catch (err) {
      this.log.error('worktree', `removing worktree ${worktree}: ${errorText(err)}`);
    }
  }
}
