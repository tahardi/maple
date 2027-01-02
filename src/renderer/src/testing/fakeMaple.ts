import type { MapleApi } from '@shared/api/mapleApi';
import type { Fetched } from '@shared/types/app/fetched';
import type { MapleConfig } from '@shared/types/config/mapleConfig';
import type { PrInfo } from '@shared/types/github/prInfo';
import type { SessionCost } from '@shared/types/tabs/sessionCost';
import type { TabState } from '@shared/types/tabs/tabState';
import type { SessionList } from '@shared/types/sessionList/sessionList';
import type { ListKind } from '@shared/types/sessionList/listKind';
import type { ChannelInfo } from '@shared/types/app/channelInfo';
import { vi } from 'vitest';

type FakeOverrides = { [A in keyof MapleApi]?: Partial<MapleApi[A]> };

export const RELEASE_CHANNEL: ChannelInfo = {
  channel: 'release',
  version: '0.1.0',
  sha: 'abc1234',
  built: '2026-12-19T10:00:00.000Z',
  switchable: true,
  reason: null,
  host: true,
};

export const FAKE_CONFIG: Fetched<MapleConfig> = {
  data: {
    worktreesDir: '/tmp/wts',
    notifications: false,
    backgroundWaitMinutes: 15,
    limitRetryMinutes: 15,
    limitGiveUpHours: 3,
    eventKeepDays: 365,
    eventMaxMegabytes: 200,
    stateBackups: 3,
    startAtOnce: 4,
    startGapSeconds: 90,
    maxWorking: 8,
    maxLoadPerCore: 0.8,
    minFreeMegabytes: 2048,
    projects: [
      {
        name: 'Bearclave',
        jiraKey: 'BEAR',
        jiraBoardId: 1,
        plannerDir: '/tmp/planner/bear',
        repo: 'tahardi/bearclave',
        otherRepos: [],
      },
      {
        name: 'Dig Days',
        jiraKey: 'DIG',
        jiraBoardId: 2,
        plannerDir: '/tmp/planner/dig',
        repo: 'tahardi/dig-days',
        otherRepos: [],
      },
    ],
    actions: [],
    remote: null,
    transcribers: [],
  },
  error: null,
  fetchedAt: '2026-10-18T12:00:00.000Z',
};

const unsubscribe = () => vi.fn();

function shownPrIsOpen(get: MapleApi['pr']['get'] | undefined): Pick<MapleApi['pr'], 'get' | 'open'> {
  let last: Promise<Fetched<PrInfo>> = Promise.resolve({ data: null, error: null, fetchedAt: null });
  return {
    get: vi.fn((tabId: string) => {
      last = get === undefined ? last : get(tabId);
      return last;
    }),
    open: vi.fn(async () => {
      const { data } = await last;
      return data?.state === 'OPEN' ? [data] : [];
    }),
  };
}

function fakeVibeTab(projectKey: string, name: string): TabState {
  return {
    id: 'vibe-tab',
    projectKey,
    kind: 'vibe',
    cardKey: null,
    sessionId: 's-vibe',
    name,
    worktreePath: null,
    worktreePaths: [],
  };
}

export function fakeMaple(overrides: FakeOverrides = {}): MapleApi {
  const shownPr = shownPrIsOpen(overrides.pr?.get);
  const maple: MapleApi = {
    config: {
      get: vi.fn(() => Promise.resolve(FAKE_CONFIG)),
      reload: vi.fn(() => Promise.resolve(FAKE_CONFIG)),
      raw: vi.fn(() => Promise.resolve({ raw: {}, error: null })),
      save: vi.fn(() => Promise.resolve(null)),
      anchorhold: vi.fn(() => Promise.resolve({ raw: null, error: 'reading Anchorhold settings: not faked' })),
      saveAnchorhold: vi.fn(() => Promise.resolve({ error: null, reindex: false })),
      pathChoices: vi.fn(() => Promise.resolve([])),
      pickPath: vi.fn(() => Promise.resolve(null)),
      onChanged: vi.fn(unsubscribe),
      onSettingsRequested: vi.fn(unsubscribe),
      onProjectsRequested: vi.fn(unsubscribe),
      ...overrides.config,
    },
    preflight: {
      run: vi.fn(() => Promise.resolve([])),
      ...overrides.preflight,
    },
    jira: {
      sprint: vi.fn(() => Promise.resolve({ data: null, error: null, fetchedAt: null })),
      backlog: vi.fn(() => Promise.resolve({ data: null, error: null, fetchedAt: null })),
      people: vi.fn(() => Promise.resolve({ data: [], error: null, fetchedAt: null })),
      me: vi.fn(() => Promise.resolve(null)),
      moveToSprint: vi.fn(() => Promise.resolve()),
      deleteCards: vi.fn(() => Promise.resolve()),
      closeCards: vi.fn(() => Promise.resolve()),
      newCard: vi.fn(() => Promise.reject(new Error('creating card: not faked'))),
      report: vi.fn(() => Promise.reject(new Error('filing report: not faked'))),
      ...overrides.jira,
    },
    tabs: {
      list: vi.fn(() => Promise.resolve([])),
      startCard: vi.fn(() => Promise.reject(new Error('starting card: not faked'))),
      openCard: vi.fn(() => Promise.reject(new Error('opening card: not faked'))),
      reviewCard: vi.fn(() => Promise.reject(new Error('opening review: not faked'))),
      openPlanner: vi.fn((projectKey: string) =>
        Promise.resolve({
          id: `planner-${projectKey}`,
          projectKey,
          kind: 'planner' as const,
          cardKey: null,
          sessionId: `s-planner-${projectKey}`,
          worktreePath: null,
          worktreePaths: [],
        }),
      ),
      openVault: vi.fn((projectKey: string) =>
        Promise.resolve({
          id: `vault-${projectKey}`,
          projectKey,
          kind: 'vault' as const,
          cardKey: null,
          sessionId: `s-vault-${projectKey}`,
          worktreePath: null,
          worktreePaths: [],
        }),
      ),
      openList: vi.fn<(kind: ListKind, projectKey: string) => Promise<TabState | null>>(() => Promise.resolve(null)),
      startListed: vi.fn((_kind: ListKind, projectKey: string, text: string) =>
        Promise.resolve(fakeVibeTab(projectKey, `Vibe: ${text}`)),
      ),
      resumeListed: vi.fn((_kind: ListKind, projectKey: string, sessionId: string) =>
        Promise.resolve({ ...fakeVibeTab(projectKey, 'Vibe: resumed'), sessionId }),
      ),
      sessionList: vi.fn<(kind: ListKind) => Promise<SessionList>>(() =>
        Promise.resolve({ current: null, sessions: [] }),
      ),
      close: vi.fn(() => Promise.resolve({ closed: true, needsConfirm: false })),
      resume: vi.fn(() => Promise.resolve()),
      startFresh: vi.fn(() => Promise.resolve()),
      selectWorktree: vi.fn(() => Promise.resolve()),
      setActive: vi.fn(),
      markUnread: vi.fn(),
      statuses: vi.fn(() => Promise.resolve([])),
      cost: vi.fn<(tabId: string) => Promise<SessionCost | null>>(() => Promise.resolve(null)),
      onStatus: vi.fn(unsubscribe),
      onChanged: vi.fn(unsubscribe),
      onActivate: vi.fn(unsubscribe),
      startQueue: vi.fn(() =>
        Promise.resolve({ cards: [], working: 0, limit: 4, waitingFor: null, gapSeconds: 90, failure: null }),
      ),
      unqueue: vi.fn(() => Promise.resolve()),
      moveQueued: vi.fn(() => Promise.resolve()),
      onQueue: vi.fn(unsubscribe),
      ...overrides.tabs,
    },
    session: {
      write: vi.fn(),
      resize: vi.fn(),
      sendPrompt: vi.fn(),
      backlog: vi.fn(() => Promise.resolve('')),
      onData: vi.fn(unsubscribe),
      onBatch: vi.fn(unsubscribe),
      onTriage: vi.fn(unsubscribe),
      ...overrides.session,
    },
    terminal: {
      open: vi.fn(() => Promise.resolve()),
      close: vi.fn(() => Promise.resolve()),
      write: vi.fn(),
      resize: vi.fn(),
      backlog: vi.fn(() => Promise.resolve('')),
      onData: vi.fn(unsubscribe),
      onExit: vi.fn(unsubscribe),
      ...overrides.terminal,
    },
    repo: {
      changes: vi.fn(() => Promise.resolve(null)),
      listFiles: vi.fn(() => Promise.resolve([])),
      info: vi.fn(() => Promise.resolve(null)),
      readFile: vi.fn((_tabId: string, path: string) => Promise.resolve({ kind: 'binary' as const, path })),
      writeFile: vi.fn(() => Promise.resolve()),
      search: vi.fn(() => Promise.resolve([])),
      onChanged: vi.fn(unsubscribe),
      ...overrides.repo,
    },
    vault: {
      list: vi.fn(() => Promise.resolve({ vaults: [], notes: [] })),
      read: vi.fn(() => Promise.resolve('')),
      search: vi.fn(() => Promise.resolve([])),
      written: vi.fn(() => Promise.resolve([])),
      before: vi.fn(() => Promise.resolve(null)),
      write: vi.fn(() => Promise.resolve()),
      createNote: vi.fn(() => Promise.resolve()),
      createFolder: vi.fn(() => Promise.resolve()),
      trash: vi.fn(() => Promise.resolve()),
      rename: vi.fn(() => Promise.resolve()),
      renameFolder: vi.fn(() => Promise.resolve()),
      duplicate: vi.fn((path: string) => Promise.resolve(path.replace(/\.md$/, ' 1.md'))),
      openInObsidian: vi.fn(() => Promise.resolve()),
      popOut: vi.fn(() => Promise.resolve()),
      onChanged: vi.fn(unsubscribe),
      onPopIn: vi.fn(unsubscribe),
      ...overrides.vault,
    },
    pr: {
      search: vi.fn(() => Promise.resolve(null)),
      approve: vi.fn(() => Promise.resolve()),
      submitReview: vi.fn(() => Promise.resolve()),
      review: vi.fn(() => Promise.resolve({ data: null, error: null, fetchedAt: null })),
      readFile: vi.fn((_tabId: string, path: string) => Promise.resolve({ kind: 'binary' as const, path })),
      comment: vi.fn(() => Promise.resolve()),
      reply: vi.fn(() => Promise.resolve()),
      resolve: vi.fn(() => Promise.resolve()),
      comments: vi.fn(() => Promise.resolve([])),
      diffLines: vi.fn(() => Promise.resolve({ ranges: {} })),
      ...overrides.pr,
      ...shownPr,
      open: overrides.pr?.open ?? shownPr.open,
    },
    reviews: {
      drafts: vi.fn(() => Promise.resolve({ data: null, error: null, fetchedAt: null })),
      onChanged: vi.fn(unsubscribe),
      ...overrides.reviews,
    },
    dictation: {
      settings: vi.fn(() => Promise.resolve({ transcribers: [], transcriber: null, autoSend: true })),
      onSettings: vi.fn(unsubscribe),
      dictate: vi.fn(() => Promise.resolve('')),
      transcribe: vi.fn(() => Promise.resolve('')),
      onToggle: vi.fn(unsubscribe),
      ...overrides.dictation,
    },
    app: {
      setNotifications: vi.fn(() => Promise.resolve()),
      warnings: vi.fn(() => Promise.resolve([])),
      xenaStatus: vi.fn(() => Promise.resolve(null)),
      onXenaStatus: vi.fn(unsubscribe),
      setLastProject: vi.fn(() => Promise.resolve()),
      lastProject: vi.fn(() => Promise.resolve(null)),
      setSeen: vi.fn(() => Promise.resolve()),
      seen: vi.fn(() => Promise.resolve({})),
      kept: vi.fn(() => Promise.resolve([])),
      discardKept: vi.fn(() => Promise.resolve()),
      onQuitRequested: vi.fn(unsubscribe),
      confirmQuit: vi.fn(),
      onReportRequested: vi.fn(unsubscribe),
      onShortcutsRequested: vi.fn(unsubscribe),
      channel: vi.fn(() => Promise.resolve(RELEASE_CHANNEL)),
      switchChannel: vi.fn(() => Promise.resolve()),
      vibeMoves: vi.fn(() => Promise.resolve(null)),
      onVibeMoves: vi.fn(unsubscribe),
      restartIntoVibe: vi.fn(() => Promise.resolve()),
      vibeBehind: vi.fn(() => Promise.resolve(null)),
      onVibeBehind: vi.fn(unsubscribe),
      mergeMain: vi.fn(() => Promise.resolve()),
      vibePhase: vi.fn(() => Promise.resolve('idle' as const)),
      onVibePhase: vi.fn(unsubscribe),
      onVibeRestartFailed: vi.fn(unsubscribe),
      releaseBehind: vi.fn(() => Promise.resolve(null)),
      onReleaseBehind: vi.fn(unsubscribe),
      updateRelease: vi.fn(() => Promise.resolve()),
      ...overrides.app,
    },
    xena: {
      settings: vi.fn(() => Promise.resolve({ files: {}, error: 'reading Xena settings: not faked' })),
      saveSettings: vi.fn(() => Promise.resolve(null)),
      check: vi.fn(() => Promise.resolve({ check: null, error: 'checking the Xena VM: not faked' })),
      release: vi.fn(() => Promise.resolve({ installed: '', latest: '', updateAvailable: false, error: 'not faked' })),
      run: vi.fn(() => Promise.resolve({ error: null, output: [] })),
      guardrails: vi.fn(() => Promise.resolve({ vm: null, hosts: [], tokenHosts: [], alwaysHosts: [], errors: [] })),
      restartSessions: vi.fn(() => Promise.resolve({ restarted: 0, busy: 0, failed: 0 })),
      ...overrides.xena,
    },
  };
  window.maple = maple;
  return maple;
}
