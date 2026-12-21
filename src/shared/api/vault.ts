import type { ChannelKind } from './mapleApi';
import type { Unsubscribe } from '../types/app/unsubscribe';
import type { VaultHit } from '../types/vault/vaultHit';
import type { VaultListing } from '../types/vault/vaultListing';

export type VaultApi = {
  list(): Promise<VaultListing>;
  read(path: string): Promise<string>;
  search(query: string): Promise<VaultHit[]>;
  written(tabId: string): Promise<string[]>;
  before(tabId: string, path: string): Promise<string | null>;
  write(path: string, text: string): Promise<void>;
  createNote(path: string): Promise<void>;
  createFolder(path: string): Promise<void>;
  trash(path: string): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  renameFolder(from: string, to: string): Promise<void>;
  duplicate(path: string): Promise<string>;
  openInObsidian(path: string): Promise<void>;
  popOut(path: string): Promise<void>;
  onChanged(cb: () => void): Unsubscribe;
  onPopIn(cb: (path: string) => void): Unsubscribe;
};

export const VAULT_CHANNELS = {
  list: 'invoke',
  read: 'invoke',
  search: 'invoke',
  written: 'invoke',
  before: 'invoke',
  write: 'invoke',
  createNote: 'invoke',
  createFolder: 'invoke',
  trash: 'invoke',
  rename: 'invoke',
  renameFolder: 'invoke',
  duplicate: 'invoke',
  openInObsidian: 'invoke',
  popOut: 'invoke',
  onChanged: 'event',
  onPopIn: 'event',
} as const satisfies { [M in keyof VaultApi]: ChannelKind };
