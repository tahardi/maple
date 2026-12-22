import { copyFile, readFile, rename, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { RawConfig } from '@shared/types/config/rawConfig';
import { appLogger } from '@main/app/log/log';
import { errorText } from '@shared/errors/errorText';
import { isRecord } from '@main/util/isRecord';
import { isMissing } from '@main/util/isMissing';
import { configDir, parseConfig, withBase } from './config';

export type Authorize = (keys: readonly string[]) => Promise<boolean>;

export const SENSITIVE_KEYS = ['remote', 'transcribers'] as const;

export async function readRawConfig(dir: string = configDir()): Promise<RawConfig> {
  try {
    const raw: unknown = JSON.parse(await readFile(join(dir, 'config.json'), 'utf8'));
    return isRecord(raw) ? { raw, error: null } : { raw: null, error: 'reading config: expected an object' };
  } catch (err) {
    return { raw: null, error: `reading config: ${errorText(err)}` };
  }
}

export async function saveConfig(
  next: Record<string, unknown>,
  authorize: Authorize,
  dir: string = configDir(),
): Promise<string | null> {
  const error = await checkAndWrite(next, authorize, dir);
  if (error === null) {
    appLogger.info('config', 'saved', {});
  } else {
    appLogger.warn('config', 'save failed', { error });
  }
  return error;
}

async function checkAndWrite(next: Record<string, unknown>, authorize: Authorize, dir: string): Promise<string | null> {
  const path = join(dir, 'config.json');
  let merged: unknown;
  try {
    merged = await withBase(next);
  } catch (err) {
    return errorText(err).replace(/^reading config: /, 'saving config: ');
  }
  const checked = parseConfig(merged, path);
  if (checked.error !== null) {
    return checked.error.replace(/^reading config: /, 'saving config: ');
  }
  const current = await readRawConfig(dir);
  const old = current.raw === null ? null : parseConfig(await withBase(current.raw).catch(() => null), path).data;
  const changed: string[] = SENSITIVE_KEYS.filter(
    (key) => JSON.stringify(old?.[key]) !== JSON.stringify(checked.data?.[key]),
  );
  if (current.raw?.base !== next.base) {
    changed.push('base');
  }
  try {
    if (changed.length > 0 && !(await authorize(changed))) {
      return 'authorizing settings change: not authorized';
    }
  } catch (err) {
    return errorText(err);
  }
  try {
    await copyFile(path, `${path}.bak`).catch((err: unknown) => {
      if (!isMissing(err)) {
        throw err;
      }
    });
    await writeFile(`${path}.tmp`, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
    await rename(`${path}.tmp`, path);
  } catch (err) {
    return `saving config: ${errorText(err)}`;
  }
  return null;
}
