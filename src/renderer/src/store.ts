import type { Draft } from '@shared/types/files/draft';
import type { Fetched } from '@shared/types/app/fetched';
import type { PreflightProblem } from '@shared/types/app/preflightProblem';
import type { Unsubscribe } from '@shared/types/app/unsubscribe';
import type { XenaStatus } from '@shared/types/app/xenaStatus';
import type { XenaAction } from '@shared/types/xena/xenaAction';
import type { XenaActionResult } from '@shared/types/xena/xenaActionResult';
import type { ChannelInfo } from '@shared/types/app/channelInfo';
import type { MapleConfig } from '@shared/types/config/mapleConfig';
import type { Dot } from '@shared/types/tabs/dot';
import type { KeptTab } from '@shared/types/tabs/keptTab';
import type { TabState } from '@shared/types/tabs/tabState';
import type { ListKind } from '@shared/types/sessionList/listKind';
import { isListed } from '@shared/sessionList/isListed';
import type { TabStatus } from '@shared/types/tabs/tabStatus';
import { create } from 'zustand';
import type { VaultMove } from '@renderer/vault/path/vaultMove';

type MapleState = {
  config: Fetched<MapleConfig> | null;
  problems: PreflightProblem[];
  warnings: string[];
  xenaStatus: XenaStatus | null;
  xenaRunning: XenaAction | null;
  xenaResult: (XenaActionResult & { action: XenaAction }) | null;
  channel: ChannelInfo | null;
  keptTabs: KeptTab[];
  projectKey: string | null;
  tabs: TabState[];
  statuses: Record<string, TabStatus>;
  since: Record<string, number>;
  seen: Record<string, Dot>;
  keptUnread: readonly string[];
  activeTabId: string | null;
  page: ListKind | null;
  pageTabs: Partial<Record<ListKind, string>>;
  confirmClose: string | null;
  lastActive: Record<string, string | null>;
  drafts: Record<string, Record<string, Draft>>;
  vaultMoves: readonly VaultMove[];
  mergeMainRequests: number;
  mergeMainStatus: 'ready' | 'starting' | 'merging' | 'restarting';
  init: () => Promise<void>;
  refreshChannel: () => void;
  selectProject: (key: string, tabId?: string | null) => void;
  activate: (tabId: string | null) => void;
  openPage: (kind: ListKind) => void;
  markSeen: (tabIds: readonly string[]) => void;
  markUnread: (tabId: string) => void;
  setTabs: (tabs: TabState[]) => void;
  setStatus: (s: TabStatus) => void;
  closeTab: (tabId: string, force: boolean) => Promise<void>;
  cancelClose: () => void;
  setDraft: (tabId: string, path: string, draft: Draft | null) => void;
  moveVault: (from: string, to: string) => void;
  dismissWarnings: () => void;
  requestMergeMain: () => void;
  discardKept: (tabId: string) => Promise<void>;
};

let unsubscribes: Unsubscribe[] = [];

function inView(tab: TabState, projectKey: string | null, activeTabId: string | null, page: ListKind | null): boolean {
  if (activeTabId === null) {
    return page === null && tab.kind === 'planner' && tab.projectKey === projectKey;
  }
  return tab.id === activeTabId;
}

function saveSeen(seen: Record<string, Dot>): void {
  window.maple.app.setSeen(seen).catch(() => undefined);
}

function loadKept(set: (state: { keptTabs: KeptTab[] }) => void): void {
  window.maple.app.kept().then(
    (keptTabs) => {
      set({ keptTabs });
    },
    () => undefined,
  );
}

function firstProject(config: Fetched<MapleConfig>): string | null {
  return config.data?.projects[0]?.jiraKey ?? null;
}

export const useMaple = create<MapleState>()((set, get) => ({
  config: null,
  problems: [],
  warnings: [],
  xenaStatus: null,
  xenaRunning: null,
  xenaResult: null,
  channel: null,
  keptTabs: [],
  projectKey: null,
  tabs: [],
  statuses: {},
  since: {},
  seen: {},
  keptUnread: [],
  activeTabId: null,
  page: null,
  pageTabs: {},
  confirmClose: null,
  lastActive: {},
  drafts: {},
  vaultMoves: [],
  mergeMainRequests: 0,
  mergeMainStatus: 'ready',

  async init() {
    const { maple } = window;
    unsubscribes.forEach((unsubscribe) => {
      unsubscribe();
    });
    unsubscribes = [
      maple.tabs.onChanged((tabs) => {
        get().setTabs(tabs);
        loadKept(set);
      }),
      maple.tabs.onStatus((s) => {
        get().setStatus(s);
      }),
      maple.tabs.onActivate((tabId) => {
        const tab = get().tabs.find((t) => t.id === tabId);
        if (tab && tab.projectKey !== get().projectKey) {
          get().selectProject(tab.projectKey, tabId);
          return;
        }
        get().activate(tabId);
      }),
      maple.config.onChanged((config) => {
        const keys = config.data?.projects.map((p) => p.jiraKey) ?? [];
        const current = get().projectKey;
        set({ config, projectKey: current !== null && keys.includes(current) ? current : firstProject(config) });
        loadKept(set);
      }),
      maple.app.onXenaStatus((xenaStatus) => {
        set({ xenaStatus });
      }),
    ];
    const [config, problems, warnings, xenaStatus, tabs, statuses, lastProject, seen, keptTabs, channel] =
      await Promise.all([
        maple.config.get(),
        maple.preflight.run(),
        maple.app.warnings().catch((): string[] => []),
        maple.app.xenaStatus().catch(() => null),
        maple.tabs.list().catch((): TabState[] => []),
        maple.tabs.statuses().catch((): TabStatus[] => []),
        maple.app.lastProject().catch(() => null),
        maple.app.seen().catch((): Record<string, Dot> => ({})),
        maple.app.kept().catch((): KeptTab[] => []),
        maple.app.channel().catch(() => null),
      ]);
    const keys = config.data?.projects.map((p) => p.jiraKey) ?? [];
    const live = get();
    const current = { ...Object.fromEntries(statuses.map((s) => [s.tabId, s])), ...live.statuses };
    const kept = Object.fromEntries(
      Object.entries(seen).filter(([id]) => !Object.hasOwn(current, id) || current[id].dot !== 'working'),
    );
    set({
      config,
      problems,
      warnings,
      xenaStatus: get().xenaStatus ?? xenaStatus,
      keptTabs,
      channel,
      tabs,
      statuses: current,
      since: { ...Object.fromEntries(statuses.map((s) => [s.tabId, Date.now()])), ...live.since },
      seen: kept,
      projectKey: lastProject !== null && keys.includes(lastProject) ? lastProject : firstProject(config),
      activeTabId: null,
    });
    if (Object.keys(kept).length !== Object.keys(seen).length) {
      saveSeen(kept);
    }
  },

  refreshChannel() {
    window.maple.app.channel().then(
      (channel) => {
        set({ channel });
      },
      () => undefined,
    );
  },

  selectProject(key, tabId) {
    const { lastActive, tabs } = get();
    const target = tabId === undefined ? (lastActive[key] ?? null) : tabId;
    set({ projectKey: key });
    window.maple.app.setLastProject(key).catch(() => undefined);
    get().activate(tabs.some((t) => t.id === target) ? target : null);
  },

  moveVault(from, to) {
    set({ vaultMoves: [...get().vaultMoves, { from, to }] });
  },

  activate(tabId) {
    const { projectKey, lastActive, tabs, markSeen, pageTabs } = get();
    const kind = tabs.find((t) => t.id === tabId)?.kind;
    set({
      activeTabId: tabId,
      page: null,
      pageTabs: kind !== undefined && isListed(kind) ? { ...pageTabs, [kind]: tabId } : pageTabs,
      lastActive: projectKey === null ? lastActive : { ...lastActive, [projectKey]: tabId },
    });
    markSeen(tabs.filter((t) => inView(t, projectKey, tabId, null)).map((t) => t.id));
    window.maple.tabs.setActive(tabId);
  },

  openPage(kind) {
    set({ activeTabId: null, page: kind });
    window.maple.tabs.setActive(null);
  },

  markSeen(tabIds) {
    const { statuses, seen, keptUnread } = get();
    if (keptUnread.some((id) => tabIds.includes(id))) {
      set({ keptUnread: keptUnread.filter((id) => !tabIds.includes(id)) });
    }
    const fresh = tabIds.filter(
      (id) => Object.hasOwn(statuses, id) && statuses[id].dot !== 'idle' && seen[id] !== statuses[id].dot,
    );
    if (fresh.length === 0) {
      return;
    }
    const next = { ...seen, ...Object.fromEntries(fresh.map((id) => [id, statuses[id].dot])) };
    set({ seen: next });
    saveSeen(next);
  },

  markUnread(tabId) {
    const { seen, activeTabId, keptUnread } = get();
    const shown = tabId === activeTabId;
    window.maple.tabs.markUnread(tabId, shown);
    if (shown && !keptUnread.includes(tabId)) {
      set({ keptUnread: [...keptUnread, tabId] });
    }
    if (!Object.hasOwn(seen, tabId)) {
      return;
    }
    const next = Object.fromEntries(Object.entries(seen).filter(([id]) => id !== tabId));
    set({ seen: next });
    saveSeen(next);
  },

  setTabs(tabs) {
    const { activeTabId, page } = get();
    if (tabs.some((t) => t.id === activeTabId)) {
      set({ tabs });
      return;
    }
    const kind = get().tabs.find((t) => t.id === activeTabId)?.kind;
    set({ tabs, activeTabId: null, page: kind !== undefined && isListed(kind) ? kind : page });
  },

  setStatus(s) {
    const { statuses, since, seen, tabs, projectKey, activeTabId, page, keptUnread } = get();
    const changed = !Object.hasOwn(statuses, s.tabId) || statuses[s.tabId].dot !== s.dot;
    const now = Date.now();
    const viewed = tabs.some((t) => t.id === s.tabId && inView(t, projectKey, activeTabId, page));
    const kept = keptUnread.includes(s.tabId);
    let nextSeen = seen;
    if (kept && changed) {
      set({ keptUnread: keptUnread.filter((id) => id !== s.tabId) });
    } else if (changed && viewed && s.dot !== 'idle') {
      nextSeen = { ...seen, [s.tabId]: s.dot };
    } else if (changed && s.dot === 'working' && Object.hasOwn(seen, s.tabId)) {
      nextSeen = Object.fromEntries(Object.entries(seen).filter(([id]) => id !== s.tabId));
    }
    set({
      statuses: { ...statuses, [s.tabId]: s },
      since: changed ? { ...since, [s.tabId]: now } : since,
      seen: nextSeen,
    });
    if (nextSeen !== seen) {
      saveSeen(nextSeen);
    }
  },

  async closeTab(tabId, force) {
    const { needsConfirm } = await window.maple.tabs.close(tabId, force);
    set({ confirmClose: needsConfirm ? tabId : null });
  },

  cancelClose() {
    set({ confirmClose: null });
  },

  setDraft(tabId, path, draft) {
    const { drafts } = get();
    const rest = Object.fromEntries(Object.entries(drafts[tabId] ?? {}).filter(([p]) => p !== path));
    set({ drafts: { ...drafts, [tabId]: draft === null ? rest : { ...rest, [path]: draft } } });
  },

  dismissWarnings() {
    set({ warnings: [] });
  },

  requestMergeMain() {
    set({ mergeMainRequests: get().mergeMainRequests + 1 });
  },

  async discardKept(tabId) {
    await window.maple.app.discardKept(tabId);
    set({ keptTabs: get().keptTabs.filter((k) => k.tab.id !== tabId) });
  },
}));
