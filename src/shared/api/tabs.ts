import type { ChannelKind } from './mapleApi';
import type { CloseResult } from '../types/tabs/closeResult';
import type { SessionCost } from '../types/tabs/sessionCost';
import type { TabState } from '../types/tabs/tabState';
import type { TabStatus } from '../types/tabs/tabStatus';
import type { Unsubscribe } from '../types/app/unsubscribe';
import type { QueueState } from '../types/queue/queueState';
import type { BetaList } from '../types/beta/betaList';

export type TabsApi = {
  list(): Promise<TabState[]>;
  startCard(projectKey: string, cardKey: string): Promise<TabState | null>;
  openCard(projectKey: string, cardKey: string): Promise<TabState>;
  reviewCard(projectKey: string, cardKey: string): Promise<TabState>;
  openPlanner(projectKey: string): Promise<TabState>;
  openVault(projectKey: string): Promise<TabState>;
  openBeta(projectKey: string): Promise<TabState | null>;
  startBeta(projectKey: string, text: string): Promise<TabState>;
  resumeBeta(projectKey: string, sessionId: string): Promise<TabState>;
  betaSessions(): Promise<BetaList>;
  close(tabId: string, force: boolean): Promise<CloseResult>;
  resume(tabId: string): Promise<void>;
  startFresh(tabId: string): Promise<void>;
  selectWorktree(tabId: string, path: string): Promise<void>;
  setActive(tabId: string | null): void;
  statuses(): Promise<TabStatus[]>;
  cost(tabId: string): Promise<SessionCost | null>;
  onStatus(cb: (s: TabStatus) => void): Unsubscribe;
  onChanged(cb: (tabs: TabState[]) => void): Unsubscribe;
  onActivate(cb: (tabId: string) => void): Unsubscribe;
  startQueue(): Promise<QueueState>;
  unqueue(cardKey: string): Promise<void>;
  moveQueued(cardKey: string, index: number): Promise<void>;
  onQueue(cb: (state: QueueState) => void): Unsubscribe;
};

export const TABS_CHANNELS = {
  list: 'invoke',
  startCard: 'invoke',
  openCard: 'invoke',
  reviewCard: 'invoke',
  openPlanner: 'invoke',
  openVault: 'invoke',
  openBeta: 'invoke',
  startBeta: 'invoke',
  resumeBeta: 'invoke',
  betaSessions: 'invoke',
  close: 'invoke',
  resume: 'invoke',
  startFresh: 'invoke',
  selectWorktree: 'invoke',
  setActive: 'send',
  statuses: 'invoke',
  cost: 'invoke',
  onStatus: 'event',
  onChanged: 'event',
  onActivate: 'event',
  startQueue: 'invoke',
  unqueue: 'invoke',
  moveQueued: 'invoke',
  onQueue: 'event',
} as const satisfies { [M in keyof TabsApi]: ChannelKind };
