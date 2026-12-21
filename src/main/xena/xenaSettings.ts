import { z } from 'zod';
import { execInput, type ExecInput } from '@main/util/execInput';
import type { XenaFile } from '@shared/types/xena/xenaFile';
import type { XenaSettings } from '@shared/types/xena/xenaSettings';
import { parseXena } from './parseXena';
import { xenaFailure } from './xenaFailure';

const READ_TIMEOUT_MS = 20_000;
const SAVE_TIMEOUT_MS = 120_000;
const NANOS = 1_000_000_000;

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

function forXena(settings: Raw): Raw {
  const { check_timeout_seconds: seconds, ...rest } = settings;
  const next = typeof seconds === 'number' ? { ...rest, check_timeout: Math.round(seconds * NANOS) } : rest;
  return { version: 1, ...next };
}

export async function readXenaSettings(exec: ExecInput = execInput('xena')): Promise<XenaSettings> {
  const result = await exec(['config', 'show', '--json'], null, READ_TIMEOUT_MS);
  const shown = result.code === 0 ? parseXena(shownSchema, result.stdout) : null;
  if (shown === null) {
    return { files: {}, error: `reading Xena settings: ${xenaFailure(result)}` };
  }
  const files = Object.fromEntries(
    Object.entries(shown.files).map(([name, f]) => [
      name,
      { exists: f.exists, settings: f.settings === undefined ? null : forMaple(f.settings), error: f.error ?? null },
    ]),
  );
  return { files, error: null };
}

export async function saveXenaSettings(
  file: XenaFile,
  settings: Raw,
  exec: ExecInput = execInput('xena'),
): Promise<string | null> {
  const result = await exec(['config', 'set', file], JSON.stringify(forXena(settings)), SAVE_TIMEOUT_MS);
  return result.code === 0 ? null : `saving Xena ${file} settings: ${xenaFailure(result)}`;
}
