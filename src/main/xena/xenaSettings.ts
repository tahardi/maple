import { z } from 'zod';
import { expandHome } from '@main/app/config/config';
import type { Authorize } from '@main/app/config/saveConfig';
import { appLogger } from '@main/app/log/log';
import { execInput, type ExecInput } from '@main/util/execInput';
import { errorText } from '@shared/errors/errorText';
import type { XenaFile } from '@shared/types/xena/xenaFile';
import type { XenaSettings } from '@shared/types/xena/xenaSettings';
import { logXenaFailure } from './logXenaFailure';
import { parseXena } from './parseXena';
import { reminderScripts } from './reminderScripts';
import { xenaFailure } from './xenaFailure';

const READ_TIMEOUT_MS = 20_000;
const SAVE_TIMEOUT_MS = 120_000;
const NANOS = 1_000_000_000;

const FOLDER_KEYS: Partial<Record<XenaFile, string>> = { audit: 'vault', backup: 'mount' };

type Raw = Record<string, unknown>;

const shownSchema = z.object({
  version: z.literal(1),
  files: z.record(
    z.string(),
    z.object({
      exists: z.boolean(),
      settings: z.record(z.string(), z.unknown()).optional(),
      error: z.string().optional(),
    }),
  ),
});

function forMaple(settings: Raw): Raw {
  const { check_timeout: timeout, ...rest } = settings;
  return typeof timeout === 'number' ? { ...rest, check_timeout_seconds: timeout / NANOS } : settings;
}

function withFolder(file: XenaFile, settings: Raw): Raw {
  const key = FOLDER_KEYS[file];
  const folder = key === undefined ? undefined : settings[key];
  return key !== undefined && typeof folder === 'string' ? { ...settings, [key]: expandHome(folder) } : settings;
}

function forXena(file: XenaFile, settings: Raw): Raw {
  const { check_timeout_seconds: seconds, ...rest } = withFolder(file, settings);
  const next = typeof seconds === 'number' ? { ...rest, check_timeout: Math.round(seconds * NANOS) } : rest;
  return { version: 1, ...next };
}

export async function readXenaSettings(exec: ExecInput = execInput('xena')): Promise<XenaSettings> {
  const result = await exec(['config', 'show', '--json'], null, READ_TIMEOUT_MS);
  const shown = result.code === 0 ? parseXena(shownSchema, result.stdout) : null;
  if (shown === null) {
    const error = `reading Xena settings: ${xenaFailure(result)}`;
    logXenaFailure('readXenaSettings', error);
    return { files: {}, error };
  }
  const files = Object.fromEntries(
    Object.entries(shown.files).map(([name, f]) => [
      name,
      { exists: f.exists, settings: f.settings === undefined ? null : forMaple(f.settings), error: f.error ?? null },
    ]),
  );
  return { files, error: null };
}

async function refusal(file: XenaFile, next: Raw, authorize: Authorize, exec: ExecInput): Promise<string | null> {
  if (file !== 'inventory') {
    return null;
  }
  const { files, error } = await readXenaSettings(exec);
  if (error !== null || reminderScripts(files.inventory?.settings) === reminderScripts(next)) {
    return error;
  }
  try {
    return (await authorize(['Xena reminder script'])) ? null : 'authorizing settings change: not authorized';
  } catch (err) {
    return errorText(err);
  }
}

export async function saveXenaSettings(
  file: XenaFile,
  settings: Raw,
  authorize: Authorize,
  exec: ExecInput = execInput('xena'),
): Promise<string | null> {
  const refused = await refusal(file, settings, authorize, exec);
  if (refused !== null) {
    return refused;
  }
  const result = await exec(['config', 'set', file], JSON.stringify(forXena(file, settings)), SAVE_TIMEOUT_MS);
  if (result.code !== 0) {
    const error = `saving Xena ${file} settings: ${xenaFailure(result)}`;
    logXenaFailure('saveXenaSettings', error);
    return error;
  }
  appLogger.info('xena', 'settings saved', { file });
  return null;
}
