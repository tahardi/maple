import type { RawConfig } from '@shared/types/config/rawConfig';
import { isRecord } from '@main/util/isRecord';
import { configDir, withBase } from './config';
import { readRawConfig } from './saveConfig';

export async function shownConfig(choice: boolean | null, dir: string = configDir()): Promise<RawConfig> {
  const { raw, error } = await readRawConfig(dir);
  if (raw === null) {
    return { raw, error };
  }
  const merged = await withBase(raw).catch(() => raw);
  const on = choice ?? (isRecord(merged) ? merged.notifications : undefined) ?? true;
  return { raw: on === (raw.notifications ?? true) ? raw : { ...raw, notifications: on }, error };
}
