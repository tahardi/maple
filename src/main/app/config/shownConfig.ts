import type { RawConfig } from '@shared/types/config/rawConfig';
import { isRecord } from '@main/util/isRecord';
import { configDir, withBase } from './config';
import { readRawConfig } from './saveConfig';

async function baseValues(raw: Record<string, unknown>): Promise<Record<string, unknown> | undefined> {
  if (!('base' in raw)) {
    return undefined;
  }
  const base = await withBase({ base: raw.base }).catch(() => undefined);
  return isRecord(base) ? base : undefined;
}

export async function shownConfig(choice: boolean | null, dir: string = configDir()): Promise<RawConfig> {
  const { raw, error } = await readRawConfig(dir);
  if (raw === null) {
    return { raw, error };
  }
  const inherited = await baseValues(raw);
  const on = choice ?? { ...inherited, ...raw }.notifications ?? true;
  return { raw: on === (raw.notifications ?? true) ? raw : { ...raw, notifications: on }, error, inherited };
}
