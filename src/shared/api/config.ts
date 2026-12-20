import type { ChannelKind } from './mapleApi';
import type { Fetched } from '../types/app/fetched';
import type { Unsubscribe } from '../types/app/unsubscribe';
import type { MapleConfig } from '../types/config/mapleConfig';
import type { RawConfig } from '../types/config/rawConfig';
import type { AnchorholdSaved } from '../types/config/anchorholdSaved';

export type ConfigApi = {
  get(): Promise<Fetched<MapleConfig>>;
  reload(): Promise<Fetched<MapleConfig>>;
  raw(): Promise<RawConfig>;
  save(raw: Record<string, unknown>): Promise<string | null>;
  anchorhold(): Promise<RawConfig>;
  saveAnchorhold(raw: Record<string, unknown>): Promise<AnchorholdSaved>;
  pathChoices(text: string): Promise<string[]>;
  pickPath(kind: 'file' | 'folder', start: string): Promise<string | null>;
  onSettingsRequested(cb: () => void): Unsubscribe;
  onProjectsRequested(cb: () => void): Unsubscribe;
  onChanged(cb: (config: Fetched<MapleConfig>) => void): Unsubscribe;
};

export const CONFIG_CHANNELS = {
  get: 'invoke',
  reload: 'invoke',
  raw: 'invoke',
  save: 'invoke',
  anchorhold: 'invoke',
  saveAnchorhold: 'invoke',
  pathChoices: 'invoke',
  pickPath: 'invoke',
  onSettingsRequested: 'event',
  onProjectsRequested: 'event',
  onChanged: 'event',
} as const satisfies { [M in keyof ConfigApi]: ChannelKind };
