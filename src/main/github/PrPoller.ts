import type { Fetched } from '@shared/types/app/fetched';
import type { ProjectConfig } from '@shared/types/config/projectConfig';
import type { PrInfo } from '@shared/types/github/prInfo';
import type { Dot } from '@shared/types/tabs/dot';
import type { TabState } from '@shared/types/tabs/tabState';
import { SETTLED_DOTS } from '@shared/status/dots';
import { worktreeRepo } from '@shared/worktree/worktree';
import { tabWorktrees } from '@shared/worktree/tabWorktrees';
import { appLogger, type Logger } from '@main/app/log/log';
import type { Runner } from '@main/app/preflight';
import { cardPrs } from './cardPrs';
import { batchKey, fetchPrs, type BatchResult, type RepoBranch } from './prBatch';

export const POLL_MS = 60_000;

export type PrPollerDeps = {
  tabs: () => TabState[];
  project: (key: string) => Promise<ProjectConfig | null>;
  branch: (worktree: string) => Promise<string>;
  remote: (worktree: string) => Promise<string | null>;
  run: Runner;
  logger?: Logger;
  now?: () => Date;
};

type Target = { tabId: string; worktree: string; branch: string; repos: string[]; cardRepos: string[] };
type Outcome = Target | { tabId: string; worktree: string; error: Error };

const EMPTY = { data: null, error: null, fetchedAt: null };

function keyOf(tabId: string, worktree: string): string {
  return JSON.stringify([tabId, worktree]);
}

function asError(err: unknown): Error {
  return err instanceof Error ? err : new Error(String(err));
}

function choose(target: Target, batch: BatchResult): PrInfo | null | Error {
  const found: PrInfo[][] = [];
  for (const repo of target.repos) {
    const prs = batch.get(batchKey({ repo, branch: target.branch })) ?? [];
    if (prs instanceof Error) {
      return prs;
    }
    found.push(prs);
  }
  const open = found.find((prs) => prs.some((pr) => pr.state === 'OPEN'));
  return (open ?? found.find((prs) => prs.length > 0))?.[0] ?? null;
}

function cardPairs(targets: readonly Target[]): { repos: string[]; branches: string[] } {
  const repos = new Set(targets.flatMap((t) => [...t.cardRepos, ...t.repos]));
  return { repos: [...repos], branches: [...new Set(targets.map((t) => t.branch))] };
}

function failed<T>(last: Fetched<T> | undefined, error: Error): Fetched<T> {
  return { data: last?.data ?? null, error: error.message, fetchedAt: last?.fetchedAt ?? null };
}

export class PrPoller {
  private results = new Map<string, Fetched<PrInfo>>();
  private cardResults = new Map<string, Fetched<PrInfo[]>>();
  private running: Promise<void> | null = null;
  private again = false;
  private started = 0;
  private finished = 0;
  private querying = false;
  private readonly log: Logger;
  private readonly now: () => Date;

  constructor(private readonly deps: PrPollerDeps) {
    this.log = deps.logger ?? appLogger;
    this.now = deps.now ?? (() => new Date());
  }

  start(): () => void {
    void this.poll();
    const timer = setInterval(() => {
      if (this.running === null) {
        void this.poll();
      }
    }, POLL_MS);
    return () => {
      clearInterval(timer);
    };
  }

  poll(): Promise<void> {
    if (this.running !== null) {
      return this.running;
    }
    this.started += 1;
    this.querying = false;
    this.running = this.pollOnce().finally(() => {
      this.finished += 1;
      this.running = null;
      if (this.again) {
        this.again = false;
        void this.poll();
      }
    });
    return this.running;
  }

  refresh(): void {
    if (this.running === null) {
      void this.poll();
      return;
    }
    this.again = true;
  }

  dotChanged(dot: Dot, prev: Dot): void {
    if (dot !== prev && SETTLED_DOTS.includes(dot)) {
      this.refresh();
    }
  }

  async latest(tabId: string, worktree: string): Promise<Fetched<PrInfo>> {
    const key = keyOf(tabId, worktree);
    while (this.running !== null) {
      await this.running;
    }
    if (!this.results.has(key)) {
      await this.poll();
    }
    return this.results.get(key) ?? EMPTY;
  }

  async cardLatest(tabId: string): Promise<Fetched<PrInfo[]>> {
    while (this.running !== null) {
      await this.running;
    }
    if (!this.cardResults.has(tabId)) {
      await this.poll();
    }
    return this.cardResults.get(tabId) ?? EMPTY;
  }

  async fresh(tabId: string, worktree: string): Promise<Fetched<PrInfo>> {
    const shared = this.running !== null && !this.querying;
    const needed = shared ? this.started : this.started + 1;
    if (!shared) {
      this.refresh();
    }
    while (this.finished < needed && this.running !== null) {
      await this.running;
    }
    return this.results.get(keyOf(tabId, worktree)) ?? EMPTY;
  }

  private async pollOnce(): Promise<void> {
    const fetchedAt = this.now().toISOString();
    const outcomes = await Promise.all(
      this.deps
        .tabs()
        .filter((tab) => tab.kind === 'card')
        .flatMap((tab) => tabWorktrees(tab).map((worktree) => this.target(tab, worktree))),
    );
    const targets = outcomes.filter((o): o is Target => !('error' in o));
    const cards = new Map<string, Target[]>();
    for (const t of targets) {
      cards.set(t.tabId, [...(cards.get(t.tabId) ?? []), t]);
    }
    const wanted: RepoBranch[] = [
      ...targets.flatMap((t) => t.repos.map((repo) => ({ repo, branch: t.branch }))),
      ...[...cards.values()].flatMap((tabTargets) => {
        const { repos, branches } = cardPairs(tabTargets);
        return repos.flatMap((repo) => branches.map((branch) => ({ repo, branch })));
      }),
    ];
    const pairs = new Map(wanted.map((pair) => [batchKey(pair), pair]));
    this.querying = true;
    const batch = await fetchPrs(this.deps.run, [...pairs.values()]);
    const nextCards = new Map<string, Fetched<PrInfo[]>>();
    for (const [tabId, tabTargets] of cards) {
      const { repos, branches } = cardPairs(tabTargets);
      const found = cardPrs(repos, branches, batch);
      if (!(found instanceof Error)) {
        nextCards.set(tabId, { data: found, error: null, fetchedAt });
        continue;
      }
      nextCards.set(tabId, failed(this.cardResults.get(tabId), found));
    }
    const logged = new Set<string>();
    const next = new Map<string, Fetched<PrInfo>>();
    for (const outcome of outcomes) {
      const key = keyOf(outcome.tabId, outcome.worktree);
      const found = 'error' in outcome ? outcome.error : choose(outcome, batch);
      if (!(found instanceof Error)) {
        next.set(key, { data: found, error: null, fetchedAt });
        continue;
      }
      next.set(key, failed(this.results.get(key), found));
      if (!nextCards.has(outcome.tabId)) {
        nextCards.set(outcome.tabId, failed(this.cardResults.get(outcome.tabId), found));
      }
      logged.add(JSON.stringify([outcome.tabId, found.message]));
      this.log.warn('gh', 'failed', {
        operation: 'pr:poll',
        tabId: outcome.tabId,
        worktree: outcome.worktree,
        error: found.message,
      });
    }
    for (const [tabId, { error }] of nextCards) {
      if (error !== null && !logged.has(JSON.stringify([tabId, error]))) {
        this.log.warn('gh', 'failed', { operation: 'pr:poll', tabId, error });
      }
    }
    this.results = next;
    this.cardResults = nextCards;
  }

  private async target(tab: TabState, worktree: string): Promise<Outcome> {
    try {
      const [project, branch, repo] = await Promise.all([
        this.deps.project(tab.projectKey),
        this.deps.branch(worktree),
        this.deps.remote(worktree),
      ]);
      if (project === null) {
        throw new Error(`finding project repo: unknown project ${tab.projectKey}`);
      }
      const cardRepos = [project.repo, ...project.otherRepos];
      if (repo !== null) {
        return { tabId: tab.id, worktree, branch, repos: [repo], cardRepos };
      }
      const named = project.otherRepos.length === 0 ? project.repo : worktreeRepo(worktree, cardRepos);
      return { tabId: tab.id, worktree, branch, repos: named === null ? cardRepos : [named], cardRepos };
    } catch (err) {
      return { tabId: tab.id, worktree, error: asError(err) };
    }
  }
}
