import type { ChannelKind } from './mapleApi';
import type { CloseResult } from '../types/tabs/closeResult';
import type { SessionCost } from '../types/tabs/sessionCost';
import type { TabState } from '../types/tabs/tabState';
import type { TabStatus } from '../types/tabs/tabStatus';
import type { Unsubscribe } from '../types/app/unsubscribe';
import type { QueueState } from '../types/queue/queueState';
import type { SessionList } from '../types/sessionList/sessionList';
import type { ListKind } from '../types/sessionList/listKind';

export type TabsApi = {
  list(): Promise<TabState[]>;
  startCard(projectKey: string, cardKey: string): Promise<TabState | null>;
  openCard(projectKey: string, cardKey: string): Promise<TabState>;
  reviewCard(projectKey: string, cardKey: string): Promise<TabState>;
  openPlanner(projectKey: string): Promise<TabState>;
  openVault(projectKey: string): Promise<TabState>;
  openList(kind: ListKind, projectKey: string): Promise<TabState | null>;
  startListed(kind: ListKind, projectKey: string, text: string): Promise<TabState>;
  resumeListed(kind: ListKind, projectKey: string, sessionId: string): Promise<TabState>;
  sessionList(kind: ListKind): Promise<SessionList>;
  close(tabId: string, force: boolean): Promise<CloseResult>;
  resume(tabId: string): Promise<void>;
  startFresh(tabId: string): Promise<void>;
  selectWorktree(tabId: string, path: string): Promise<void>;
  setActive(tabId: string | null): void;
  markUnread(tabId: string, shown: boolean): void;
  markRead(tabId: string): void;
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
  openList: 'invoke',
  startListed: 'invoke',
  resumeListed: 'invoke',
  sessionList: 'invoke',
  close: 'invoke',
  resume: 'invoke',
  startFresh: 'invoke',
  selectWorktree: 'invoke',
  setActive: 'send',
  markUnread: 'send',
  markRead: 'send',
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
