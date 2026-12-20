import { z } from 'zod';
import { execInput, type ExecInput, type ExecResult } from '@main/util/execInput';
import type { XenaAction } from '@shared/types/xena/xenaAction';
import type { XenaActionResult } from '@shared/types/xena/xenaActionResult';
import type { XenaChecked } from '@shared/types/xena/xenaChecked';
import type { XenaRelease } from '@shared/types/xena/xenaRelease';
import { xenaFailure } from './xenaFailure';

const CHECK_TIMEOUT_MS = 60_000;
const UPDATE_TIMEOUT_MS = 30 * 60_000;
const ACTION_TIMEOUT_MS = 15 * 60_000;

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

function parse<T>(schema: z.ZodType<T>, stdout: string): T | null {
  try {
    const parsed = schema.safeParse(JSON.parse(stdout));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

function lines(text: string): string[] {
  return text.split('\n').filter((line) => line.trim() !== '');
}

export async function checkXenaVm(exec: ExecInput = execInput('xena')): Promise<XenaChecked> {
  const result = await exec(['vm', 'check', '--json'], null, CHECK_TIMEOUT_MS);
  const c = parse(checkSchema, result.stdout);
  if (c === null) {
    return { check: null, error: `checking the Xena VM: ${xenaFailure(result)}` };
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
  const u = parse(updateSchema, result.stdout);
  if (u === null) {
    return { error: `updating the Xena VM: ${xenaFailure(result)}`, output: [] };
  }
  return { error: u.error === undefined ? null : `updating the Xena VM: ${u.error}`, output: u.output };
}

export async function runXenaVm(action: XenaAction, exec: ExecInput = execInput('xena')): Promise<XenaActionResult> {
  if (action === 'update') {
    return updated(await exec(['vm', 'update', '--yes', '--json'], null, UPDATE_TIMEOUT_MS));
  }
  const result = await exec(['vm', action, '--yes'], null, ACTION_TIMEOUT_MS);
  return {
    error: result.code === 0 ? null : `running xena vm ${action}: ${xenaFailure(result)}`,
    output: lines(result.stdout),
  };
}

export async function xenaRelease(exec: ExecInput = execInput('xena')): Promise<XenaRelease> {
  const result = await exec(['version', '--json'], null, CHECK_TIMEOUT_MS);
  const r = parse(releaseSchema, result.stdout);
  if (r === null) {
    const reason = result.code === 0 ? 'xena printed unreadable output' : xenaFailure(result);
    return { installed: '', latest: '', updateAvailable: false, error: `checking for a Xena release: ${reason}` };
  }
  return { installed: r.installed, latest: r.latest, updateAvailable: r.update_available, error: r.error ?? null };
}
