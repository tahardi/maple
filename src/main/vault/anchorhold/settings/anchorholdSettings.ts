import type { AnchorholdSaved } from '@shared/types/config/anchorholdSaved';
import type { RawConfig } from '@shared/types/config/rawConfig';
import type { Authorize } from '@main/app/config/saveConfig';
import { anchorholdExec, type AnchorholdExec, type AnchorholdResult } from './anchorholdExec';
import { anchorholdRisks } from './anchorholdRisks';

const TIMEOUT_MS = 20_000;
const NOT_FOUND = 127;

function failure(result: AnchorholdResult): string {
  if (result.code === NOT_FOUND) {
    return "anchorhold is not installed or not on Maple's PATH";
  }
  const last = result.stderr
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .at(-1);
  return last ?? `exit code ${String(result.code)}`;
}

function parseObject(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export async function readAnchorholdSettings(exec: AnchorholdExec = anchorholdExec): Promise<RawConfig> {
  const result = await exec(['config', 'show', '--json'], null, TIMEOUT_MS);
  if (result.code !== 0) {
    return { raw: null, error: `reading Anchorhold settings: ${failure(result)}` };
  }
  const raw = parseObject(result.stdout);
  return raw === null
    ? { raw: null, error: 'reading Anchorhold settings: anchorhold printed unreadable output' }
    : { raw, error: null };
}

export async function saveAnchorholdSettings(
  next: Record<string, unknown>,
  authorize: Authorize,
  exec: AnchorholdExec = anchorholdExec,
): Promise<AnchorholdSaved> {
  const current = await readAnchorholdSettings(exec);
  const risks = anchorholdRisks(current.raw ?? {}, next);
  if (risks.length > 0 && !(await authorize(risks))) {
    return { error: 'authorizing settings change: not authorized', reindex: false };
  }
  const result = await exec(['config', 'set'], JSON.stringify(next), TIMEOUT_MS);
  if (result.code !== 0) {
    return { error: `saving Anchorhold settings: ${failure(result)}`, reindex: false };
  }
  return { error: null, reindex: parseObject(result.stdout)?.reindex === true };
}
