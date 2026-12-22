import type { Runner } from '@main/remote/runner';
import type { BrowserWindow } from 'electron';
import type { MapleConfig } from '@shared/types/config/mapleConfig';
import type { ProjectConfig } from '@shared/types/config/projectConfig';
import type { Dot } from '@shared/types/tabs/dot';
import type { TabState } from '@shared/types/tabs/tabState';
import type { XenaStatus } from '@shared/types/app/xenaStatus';
import type { Channel } from '@shared/types/app/channel';
import type { ChannelInfo } from '@shared/types/app/channelInfo';
import type { VibeMoves } from '@shared/types/app/vibeMoves';
import type { VibeBehind } from '@shared/types/app/vibeBehind';
import type { PrPoller } from '@main/github/PrPoller';
import type { SessionManager } from '@main/sessions/SessionManager';
import type { StartQueue } from '@main/sessions/StartQueue';
import type { StatusEngine } from '@main/sessions/StatusEngine';
import type { Terminals } from '@main/sessions/Terminals';
import type { JiraClient } from '@main/jira/JiraClient';
import type { JiraCreds } from '@main/jira/readCreds';
import type { ZoomChange } from '@main/app/window/zoom/zoom';
import { registerApp } from './app';
import { registerConfig } from './config';
import { registerDictation } from './dictation';
import type { Dictation } from '@main/dictation/Dictation';
import { registerJira } from './jira';
import { registerPr } from './pr';
import { registerPreflight } from './preflight';
import { registerRepo } from './repo';
import { registerReviews } from './reviews';
import { registerSession } from './session';
import { registerTabs } from './tabs';
import type { ListedSessions } from '@main/sessionList/ListedSessions';
import type { ListKind } from '@shared/types/sessionList/listKind';
import { registerTerminal } from './terminal';
import { registerVault } from './vault';
import { registerXena } from './xena';

export type IpcDeps = {
  window: () => BrowserWindow | null;
  worktreeFor: (tabId: string) => string | null;
  project: (projectKey: string) => Promise<ProjectConfig | null>;
  sessions: SessionManager;
  terminals: Terminals;
  status: StatusEngine;
  setActiveTab: (tabId: string | null) => void;
  notificationsChoice: () => boolean | null;
  setNotifications: (on: boolean) => Promise<void>;
  setZoom: (change: ZoomChange) => Promise<void>;
  warnings: () => string[];
  xenaStatus: () => XenaStatus | null;
  configLoaded: (config: MapleConfig | null) => Promise<void>;
  setLastProject: (key: string) => Promise<void>;
  lastProject: () => Promise<string | null>;
  setSeen: (seen: Record<string, Dot>) => Promise<void>;
  seen: () => Promise<Record<string, Dot>>;
  startQueue: StartQueue;
  startReview: (projectKey: string, cardKey: string) => Promise<TabState>;
  prs: Pick<PrPoller, 'latest' | 'search' | 'refresh'>;
  jira: Promise<JiraClient>;
  jiraCreds: Promise<JiraCreds>;
  watchVault: (dirs: readonly string[]) => void;
  openNoteWindow: (path: string) => void;
  vaultsChanged: () => void;
  reviewsDir: string;
  runner: Runner;
  home: string;
  lists: Record<ListKind, ListedSessions>;
  channel: () => Promise<ChannelInfo>;
  switchChannel: (to: Channel) => Promise<void>;
  vibeMoves: () => VibeMoves | null;
  restartIntoVibe: (() => Promise<void>) | null;
  vibeBehind: () => VibeBehind | null;
  mergeMain: ((restart: () => Promise<void>, unmerged: () => void) => Promise<void>) | null;
  releaseBehind: () => VibeMoves | null;
  updateRelease: (() => Promise<void>) | null;
  dictation: Dictation;
};

const registrars: readonly ((deps: IpcDeps) => void)[] = [
  registerConfig,
  registerPreflight,
  registerJira,
  registerTabs,
  registerSession,
  registerTerminal,
  registerRepo,
  registerVault,
  registerPr,
  registerReviews,
  registerDictation,
  registerApp,
  registerXena,
];

export function registerIpc(deps: IpcDeps): void {
  for (const register of registrars) {
    register(deps);
  }
}
