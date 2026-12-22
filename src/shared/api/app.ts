import type { ChannelKind } from './mapleApi';
import type { Unsubscribe } from '../types/app/unsubscribe';
import type { Dot } from '../types/tabs/dot';
import type { KeptTab } from '../types/tabs/keptTab';
import type { XenaStatus } from '../types/app/xenaStatus';
import type { Channel } from '../types/app/channel';
import type { ChannelInfo } from '../types/app/channelInfo';
import type { VibeMoves } from '../types/app/vibeMoves';
import type { VibeBehind } from '../types/app/vibeBehind';
import type { VibePhase } from '../types/app/vibePhase';

export type AppApi = {
  setNotifications(on: boolean): Promise<void>;
  warnings(): Promise<string[]>;
  xenaStatus(): Promise<XenaStatus | null>;
  onXenaStatus(cb: (s: XenaStatus) => void): Unsubscribe;
  setLastProject(key: string): Promise<void>;
  lastProject(): Promise<string | null>;
  setSeen(seen: Record<string, Dot>): Promise<void>;
  seen(): Promise<Record<string, Dot>>;
  kept(): Promise<KeptTab[]>;
  discardKept(tabId: string): Promise<void>;
  onQuitRequested(cb: (workingCardKeys: string[]) => void): Unsubscribe;
  confirmQuit(): void;
  onReportRequested(cb: () => void): Unsubscribe;
  onShortcutsRequested(cb: () => void): Unsubscribe;
  channel(): Promise<ChannelInfo>;
  switchChannel(to: Channel): Promise<void>;
  vibeMoves(): Promise<VibeMoves | null>;
  onVibeMoves(cb: (m: VibeMoves) => void): Unsubscribe;
  restartIntoVibe(): Promise<void>;
  vibeBehind(): Promise<VibeBehind | null>;
  onVibeBehind(cb: (b: VibeBehind) => void): Unsubscribe;
  mergeMain(): Promise<void>;
  vibePhase(): Promise<VibePhase>;
  onVibePhase(cb: (p: VibePhase) => void): Unsubscribe;
  onVibeRestartFailed(cb: (error: string) => void): Unsubscribe;
  releaseBehind(): Promise<VibeMoves | null>;
  onReleaseBehind(cb: (b: VibeMoves) => void): Unsubscribe;
  updateRelease(): Promise<void>;
};

export const APP_CHANNELS = {
  setNotifications: 'invoke',
  warnings: 'invoke',
  xenaStatus: 'invoke',
  onXenaStatus: 'event',
  setLastProject: 'invoke',
  lastProject: 'invoke',
  setSeen: 'invoke',
  seen: 'invoke',
  kept: 'invoke',
  discardKept: 'invoke',
  onQuitRequested: 'event',
  confirmQuit: 'send',
  onReportRequested: 'event',
  onShortcutsRequested: 'event',
  channel: 'invoke',
  switchChannel: 'invoke',
  vibeMoves: 'invoke',
  onVibeMoves: 'event',
  restartIntoVibe: 'invoke',
  vibeBehind: 'invoke',
  onVibeBehind: 'event',
  mergeMain: 'invoke',
  vibePhase: 'invoke',
  onVibePhase: 'event',
  onVibeRestartFailed: 'event',
  releaseBehind: 'invoke',
  onReleaseBehind: 'event',
  updateRelease: 'invoke',
} as const satisfies { [M in keyof AppApi]: ChannelKind };
