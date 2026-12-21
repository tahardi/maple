import type { ChannelKind } from './mapleApi';
import type { Unsubscribe } from '../types/app/unsubscribe';
import type { TriageMark } from '../types/jira/triageMark';

export type SessionApi = {
  write(tabId: string, data: string): void;
  resize(tabId: string, cols: number, rows: number): void;
  sendPrompt(tabId: string, text: string): void;
  backlog(tabId: string): Promise<string>;
  onData(tabId: string, cb: (data: string) => void): Unsubscribe;
  onBatch(projectKey: string, cb: (keys: string[]) => void): Unsubscribe;
  onTriage(projectKey: string, cb: (mark: TriageMark) => void): Unsubscribe;
};

export const SESSION_CHANNELS = {
  write: 'send',
  resize: 'send',
  sendPrompt: 'send',
  backlog: 'invoke',
  onData: 'event',
  onBatch: 'event',
  onTriage: 'event',
} as const satisfies { [M in keyof SessionApi]: ChannelKind };
