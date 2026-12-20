import type { ChannelKind } from './mapleApi';
import type { Unsubscribe } from '../types/app/unsubscribe';
import type { Dot } from '../types/tabs/dot';
import type { KeptTab } from '../types/tabs/keptTab';
import type { XenaStatus } from '../types/app/xenaStatus';
import type { Channel } from '../types/app/channel';
import type { ChannelInfo } from '../types/app/channelInfo';
import type { BetaMoves } from '../types/app/betaMoves';
import type { BetaBehind } from '../types/app/betaBehind';
import type { BetaPhase } from '../types/app/betaPhase';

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
  betaMoves(): Promise<BetaMoves | null>;
  onBetaMoves(cb: (m: BetaMoves) => void): Unsubscribe;
  restartIntoBeta(): Promise<void>;
  betaBehind(): Promise<BetaBehind | null>;
  onBetaBehind(cb: (b: BetaBehind) => void): Unsubscribe;
  mergeMain(): Promise<void>;
  betaPhase(): Promise<BetaPhase>;
  onBetaPhase(cb: (p: BetaPhase) => void): Unsubscribe;
  onBetaRestartFailed(cb: (error: string) => void): Unsubscribe;
  onMergeMainRequested(cb: () => void): Unsubscribe;
  releaseBehind(): Promise<BetaMoves | null>;
  onReleaseBehind(cb: (b: BetaMoves) => void): Unsubscribe;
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
  betaMoves: 'invoke',
  onBetaMoves: 'event',
  restartIntoBeta: 'invoke',
  betaBehind: 'invoke',
  onBetaBehind: 'event',
  mergeMain: 'invoke',
  betaPhase: 'invoke',
  onBetaPhase: 'event',
  onBetaRestartFailed: 'event',
  onMergeMainRequested: 'event',
  releaseBehind: 'invoke',
  onReleaseBehind: 'event',
  updateRelease: 'invoke',
} as const satisfies { [M in keyof AppApi]: ChannelKind };
