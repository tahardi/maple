import { EventEmitter } from 'node:events';
import { cardPrompt } from '@shared/prompts/cardPrompt';
import { reviewPrompt } from '@shared/prompts/reviewPrompt';
import type { MapleConfig } from '@shared/types/config/mapleConfig';
import type { KeptTab } from '@shared/types/tabs/keptTab';
import type { TriageMark } from '@shared/types/jira/triageMark';
import type { HookEvent } from '@shared/types/tabs/hookEvent';
import type { TabState } from '@shared/types/tabs/tabState';
import type { ListKind } from '@shared/types/sessionList/listKind';
import { isListed } from '@shared/sessionList/isListed';
import { appLogger, type Logger } from '@main/app/log/log';
import type { DesktopHooks } from './hooks/desktopHooks';
import type { Runner } from '@main/remote/runner';
import { ClaudeProcesses } from './manager/ClaudeProcesses';
import { TabRegistry } from './manager/TabRegistry';
import { TabSaver } from './manager/TabSaver';
import { WorktreeTracker } from './manager/WorktreeTracker';
import { lastAnswer } from './planner/lastAnswer';
import { PlannerAnswers } from './planner/PlannerAnswers';
import { projectsDir, transcriptFiles } from './transcripts/transcripts';
import { withSelectedWorktree, withWorktrees } from './manager/worktreeSelection';

export type SessionDeps = {
  config: () => MapleConfig;
  tmuxConf: string;
  endTmux: (name: string) => Promise<void>;
  reconnect: () => Promise<boolean>;
  save: (tabs: TabState[], closedSessions: Record<string, string>) => Promise<void>;
  closedSessions: Record<string, string>;
  uuid: () => string;
  logger?: Logger;
  runner: Runner;
  home: string;
  hooks: DesktopHooks | null;
  saveVaultDir: () => string;
};

type Events = {
  data: [tabId: string, data: string];
  spawn: [tabId: string, prompted: boolean, resumed: boolean];
  exit: [tabId: string, code: number];
  input: [tabId: string];
  interrupt: [tabId: string];
  batch: [projectKey: string, keys: string[]];
  triage: [projectKey: string, mark: TriageMark];
  changed: [tabs: TabState[]];
};

export class SessionManager extends EventEmitter<Events> {
  private readonly log: Logger;
  private readonly tabs: TabRegistry;
  private readonly saver: TabSaver;
  private readonly worktrees: WorktreeTracker;
  private readonly processes: ClaudeProcesses;
  private readonly answers: PlannerAnswers;

  constructor(private readonly deps: SessionDeps) {
    super();
    this.log = deps.logger ?? appLogger;
    this.tabs = new TabRegistry(deps.closedSessions);
    this.saver = new TabSaver({ save: deps.save, snapshot: () => this.tabs.snapshot(), logger: this.log });
    this.worktrees = new WorktreeTracker({
      runner: deps.runner,
      worktreesDir: () => deps.config().worktreesDir,
      current: (tabId) => this.tabs.get(tabId)?.worktreePaths ?? null,
      found: (tabId, paths) => {
        this.setWorktrees(tabId, paths);
      },
      logger: this.log,
    });
    this.processes = new ClaudeProcesses(deps);
    this.processes.on('data', (...args) => this.emit('data', ...args));
    this.processes.on('spawn', (...args) => this.emit('spawn', ...args));
    this.processes.on('exit', (...args) => this.emit('exit', ...args));
    this.processes.on('input', (...args) => this.emit('input', ...args));
    this.processes.on('interrupt', (...args) => this.emit('interrupt', ...args));
    this.answers = new PlannerAnswers(
      (sessionId) => lastAnswer(deps.runner, sessionId, projectsDir(deps.home)),
      this.log,
    );
    this.answers.on('batch', (...args) => this.emit('batch', ...args));
    this.answers.on('triage', (...args) => this.emit('triage', ...args));
  }

  hook(event: HookEvent): void {
    const tab = this.tabs.get(event.tabId);
    if (event.event === 'Stop' && tab?.kind === 'planner') {
      void this.answers.stopped(tab.projectKey, event.sessionId ?? tab.sessionId);
    }
  }

  startCard(projectKey: string, cardKey: string, failures: readonly string[] = []): TabState {
    return (
      this.tabs.findCard(projectKey, cardKey) ??
      this.open(projectKey, 'card', cardKey, null, cardPrompt(cardKey, failures), null)
    );
  }

  openCard(projectKey: string, cardKey: string, resumeId: string | null, tabId: string | null = null): TabState {
    return (
      this.tabs.findCard(projectKey, cardKey) ??
      this.open(projectKey, 'card', cardKey, resumeId ?? this.tabs.resumeIdFor(projectKey, cardKey), null, tabId)
    );
  }

  reviewCard(projectKey: string, cardKey: string): TabState {
    return (
      this.tabs.findCard(projectKey, cardKey) ??
      this.open(projectKey, 'card', cardKey, null, reviewPrompt(cardKey), null, true)
    );
  }

  openReview(projectKey: string, cardKey: string, resumeId: string, tabId: string): TabState {
    return (
      this.tabs.findCard(projectKey, cardKey) ?? this.open(projectKey, 'card', cardKey, resumeId, null, tabId, true)
    );
  }

  openPlanner(projectKey: string, resumeId: string | null, tabId: string | null = null): TabState {
    return this.tabs.findKind(projectKey, 'planner') ?? this.open(projectKey, 'planner', null, resumeId, null, tabId);
  }

  openVault(projectKey: string, resumeId: string | null, tabId: string | null = null): TabState {
    const existing = this.tabs.list().find((tab) => tab.kind === 'vault');
    if (existing) {
      return existing;
    }
    return this.open(projectKey, 'vault', null, resumeId, null, tabId);
  }

  async openListed(
    projectKey: string,
    tabId: string,
    kind: ListKind,
    next: { sessionId: string; name: string; resume: boolean; prompt: string | null },
  ): Promise<TabState> {
    const old = this.tabs.get(tabId);
    if (old !== null && old.sessionId === next.sessionId && this.processes.isAlive(tabId)) {
      return old;
    }
    if (old !== null) {
      await this.processes.kill(tabId);
    }
    const tab: TabState = {
      id: tabId,
      projectKey,
      kind,
      cardKey: null,
      sessionId: next.sessionId,
      name: next.name,
      worktreePath: null,
      worktreePaths: [],
    };
    if (old === null) {
      this.tabs.add(tab);
    } else {
      this.tabs.update(tab);
    }
    try {
      this.processes.launch(tab, { resume: next.resume, prompt: next.prompt });
    } catch (err) {
      if (old === null) {
        this.tabs.drop(tabId);
      }
      throw err;
    }
    this.changed();
    return tab;
  }

  resume(tabId: string): void {
    this.processes.launch(this.tabs.require(tabId), { resume: true, prompt: null });
  }

  async restart(tabId: string): Promise<void> {
    const tab = this.tabs.require(tabId);
    const saved = await transcriptFiles(this.deps.runner, tab.sessionId, projectsDir(this.deps.home)).catch(() => []);
    await this.processes.kill(tabId);
    this.processes.launch(tab, { resume: saved !== null, prompt: null });
    this.changed();
  }

  async startFresh(tabId: string): Promise<void> {
    if (isListed(this.tabs.require(tabId).kind)) {
      throw new Error('starting fresh: start a new session from New session instead');
    }
    await this.processes.kill(tabId);
    const tab = { ...this.tabs.require(tabId), sessionId: this.deps.uuid() };
    this.tabs.update(tab);
    const promptFor = tab.review === true ? reviewPrompt : cardPrompt;
    const prompt = tab.cardKey === null ? null : promptFor(tab.cardKey);
    this.processes.launch(tab, { resume: false, prompt });
    this.changed();
  }

  async close(tabId: string): Promise<void> {
    if (this.tabs.get(tabId) === null) {
      return;
    }
    this.worktrees.stop(tabId);
    await this.processes.kill(tabId);
    this.processes.forget(tabId);
    this.tabs.close(tabId);
    this.changed();
  }

  killAll(): void {
    this.worktrees.stopAll();
    this.processes.killAll();
  }

  hasProject(projectKey: string): boolean {
    return this.deps.config().projects.some((p) => p.jiraKey === projectKey);
  }

  firstProject(): string | null {
    return this.deps.config().projects[0]?.jiraKey ?? null;
  }

  get(tabId: string): TabState | null {
    return this.tabs.get(tabId);
  }

  sessionOf(cardKey: string): string | null {
    return this.tabs.sessionOf(cardKey);
  }

  list(): TabState[] {
    return this.tabs.list();
  }

  setWorktrees(tabId: string, paths: string[]): void {
    this.tabs.update(withWorktrees(this.tabs.require(tabId), paths));
    this.changed();
  }

  selectWorktree(tabId: string, path: string): void {
    const tab = withSelectedWorktree(this.tabs.require(tabId), path);
    this.tabs.update(tab);
    this.log.info('worktree', 'selected', { cardKey: tab.cardKey, path });
    this.changed();
  }

  holdSaves(): () => void {
    return this.saver.hold();
  }

  keep(tab: TabState, reason: string): void {
    this.tabs.keep(tab, reason);
  }

  keptTabs(): KeptTab[] {
    return this.tabs.keptTabs();
  }

  discardKept(tabId: string): void {
    this.tabs.discardKept(tabId);
    this.changed();
  }

  write(tabId: string, data: string): void {
    this.processes.write(tabId, data);
  }

  resize(tabId: string, cols: number, rows: number): void {
    this.processes.resize(tabId, cols, rows);
  }

  sendPrompt(tabId: string, text: string): void {
    this.processes.sendPrompt(tabId, text);
  }

  backlog(tabId: string): string {
    return this.processes.backlog(tabId);
  }

  isAlive(tabId: string): boolean {
    return this.processes.isAlive(tabId);
  }

  private open(
    projectKey: string,
    kind: TabState['kind'],
    cardKey: string | null,
    resumeId: string | null,
    prompt: string | null,
    tabId: string | null,
    review = false,
  ): TabState {
    const tab: TabState = {
      id: tabId ?? this.deps.uuid(),
      projectKey,
      kind,
      cardKey,
      sessionId: resumeId ?? this.deps.uuid(),
      worktreePath: null,
      worktreePaths: [],
      ...(review ? { review } : {}),
    };
    this.tabs.add(tab);
    try {
      this.processes.launch(tab, { resume: resumeId !== null, prompt });
    } catch (err) {
      this.tabs.drop(tab.id);
      throw err;
    }
    this.tabs.forgetKept(tab);
    this.changed();
    if (cardKey !== null) {
      this.worktrees.track(tab.id, cardKey);
    }
    return tab;
  }

  private changed(): void {
    this.saver.changed();
    this.emit('changed', this.list());
  }
}
