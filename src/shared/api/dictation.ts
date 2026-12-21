import type { ChannelKind } from './mapleApi';
import type { Unsubscribe } from '../types/app/unsubscribe';
import type { DictationSettings } from '../types/dictation/dictationSettings';

export type DictationApi = {
  settings(): Promise<DictationSettings>;
  onSettings(cb: (settings: DictationSettings) => void): Unsubscribe;
  dictate(tabId: string, audio: Uint8Array): Promise<string>;
  transcribe(audio: Uint8Array): Promise<string>;
  onToggle(cb: () => void): Unsubscribe;
};

export const DICTATION_CHANNELS = {
  settings: 'invoke',
  onSettings: 'event',
  dictate: 'invoke',
  transcribe: 'invoke',
  onToggle: 'event',
} as const satisfies { [M in keyof DictationApi]: ChannelKind };
