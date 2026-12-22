import type { ChannelKind } from './mapleApi';
import type { XenaAction } from '../types/xena/xenaAction';
import type { XenaActionResult } from '../types/xena/xenaActionResult';
import type { XenaChecked } from '../types/xena/xenaChecked';
import type { XenaFile } from '../types/xena/xenaFile';
import type { XenaGuardrails } from '../types/xena/xenaGuardrails';
import type { RestartedSessions } from '../types/xena/restartedSessions';
import type { XenaRelease } from '../types/xena/xenaRelease';
import type { XenaSettings } from '../types/xena/xenaSettings';

export type XenaApi = {
  settings(): Promise<XenaSettings>;
  saveSettings(file: XenaFile, settings: Record<string, unknown>): Promise<string | null>;
  check(): Promise<XenaChecked>;
  release(): Promise<XenaRelease>;
  run(action: XenaAction): Promise<XenaActionResult | null>;
  guardrails(): Promise<XenaGuardrails>;
  restartSessions(): Promise<RestartedSessions>;
};

export const XENA_CHANNELS = {
  settings: 'invoke',
  saveSettings: 'invoke',
  check: 'invoke',
  release: 'invoke',
  run: 'invoke',
  guardrails: 'invoke',
  restartSessions: 'invoke',
} as const satisfies { [M in keyof XenaApi]: ChannelKind };
