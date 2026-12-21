import { z } from 'zod';
import { appLogger } from '@main/app/log/log';
import { execInput, type ExecInput, type ExecResult } from '@main/util/execInput';
import type { XenaAction } from '@shared/types/xena/xenaAction';
import type { XenaActionResult } from '@shared/types/xena/xenaActionResult';
import type { XenaChecked } from '@shared/types/xena/xenaChecked';
import type { XenaRelease } from '@shared/types/xena/xenaRelease';
import { logXenaFailure } from './logXenaFailure';
import { parseXena } from './parseXena';
import { xenaFailure } from './xenaFailure';

const CHECK_TIMEOUT_MS = 60_000;
const UPDATE_TIMEOUT_MS = 30 * 60_000;
const ACTION_TIMEOUT_MS = 15 * 60_000;
const CANCELLED = /authentication cancelled/;

const checkSchema = z.object({
  version: z.literal(1),
  up_to_date: z.boolean(),
  needs_rebuild: z.boolean(),
  summary: z.string(),
  changes: z.array(z.object({ part: z.string(), in_place: z.boolean() })),
});

const updateSchema = z.object({
  version: z.literal(1),
  output: z.array(z.string()),
  error: z.string().optional(),
});

const releaseSchema = z.object({
  version: z.literal(1),
  installed: z.string(),
  latest: z.string(),
  update_available: z.boolean(),
  error: z.string().optional(),
});

function lines(text: string): string[] {
  return text.split('\n').filter((line) => line.trim() !== '');
}

export async function checkXenaVm(exec: ExecInput = execInput('xena')): Promise<XenaChecked> {
  const result = await exec(['vm', 'check', '--json'], null, CHECK_TIMEOUT_MS);
  const c = parseXena(checkSchema, result.stdout);
  if (c === null) {
    const error = `checking the Xena VM: ${xenaFailure(result)}`;
    logXenaFailure('checkXenaVm', error);
    return { check: null, error };
  }
  return {
    check: {
      upToDate: c.up_to_date,
      needsRebuild: c.needs_rebuild,
      summary: c.summary,
      changes: c.changes.map((ch) => ({ part: ch.part, inPlace: ch.in_place })),
    },
    error: null,
  };
}

function updated(result: ExecResult): XenaActionResult {
  const u = parseXena(updateSchema, result.stdout);
  if (u === null) {
    return { error: `updating the Xena VM: ${xenaFailure(result)}`, output: [] };
  }
  const failed = u.error ?? (result.code === 0 ? null : xenaFailure(result));
  return { error: failed === null ? null : `updating the Xena VM: ${failed}`, output: u.output };
}

async function run(action: XenaAction, exec: ExecInput): Promise<XenaActionResult> {
  if (action === 'update') {
    return updated(await exec(['vm', 'update', '--yes', '--json'], null, UPDATE_TIMEOUT_MS));
  }
  const result = await exec(['vm', action, '--yes'], null, ACTION_TIMEOUT_MS);
  return {
    error: result.code === 0 ? null : `running xena vm ${action}: ${xenaFailure(result)}`,
    output: lines(result.stdout),
  };
}

export async function runXenaVm(
  action: XenaAction,
  exec: ExecInput = execInput('xena'),
): Promise<XenaActionResult | null> {
  const result = await run(action, exec);
  if (result.error !== null && CANCELLED.test(result.error)) {
    appLogger.info('xena', 'vm command cancelled', { action });
    return null;
  }
  if (result.error === null) {
    appLogger.info('xena', 'vm command done', { action });
  } else {
    logXenaFailure('runXenaVm', result.error);
  }
  return result;
}

export async function xenaRelease(exec: ExecInput = execInput('xena')): Promise<XenaRelease> {
  const result = await exec(['version', '--json'], null, CHECK_TIMEOUT_MS);
  const r = parseXena(releaseSchema, result.stdout);
  if (r === null) {
    const error = `checking for a Xena release: ${xenaFailure(result)}`;
    logXenaFailure('xenaRelease', error);
    return { installed: '', latest: '', updateAvailable: false, error };
  }
  if (r.error !== undefined) {
    logXenaFailure('xenaRelease', r.error);
  }
  return { installed: r.installed, latest: r.latest, updateAvailable: r.update_available, error: r.error ?? null };
}
