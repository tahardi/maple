import type { Authorize } from '@main/app/config/saveConfig';
import { appLogger } from '@main/app/log/log';
import { execInput, type ExecInput, type ExecResult } from '@main/util/execInput';
import { isRecord } from '@main/util/isRecord';
import { errorText } from '@shared/errors/errorText';
import type { AnchorholdSaved } from '@shared/types/config/anchorholdSaved';
import type { RawConfig } from '@shared/types/config/rawConfig';
import { anchorholdFailure } from '../anchorholdFailure';
import { anchorholdRisks } from './anchorholdRisks';

const TIMEOUT_MS = 20_000;

function failure(command: 'config show' | 'config set', result: ExecResult): string {
  return anchorholdFailure(command, result, (last) => last ?? `exit code ${String(result.code)}`);
}

function parseRecord(text: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(text);
    return isRecord(value) ? value : null;
  } catch {
    return null;
  }
}

export async function readAnchorholdSettings(exec: ExecInput = execInput('anchorhold')): Promise<RawConfig> {
  const result = await exec(['config', 'show', '--json'], null, TIMEOUT_MS);
  if (result.code !== 0) {
    return { raw: null, error: `reading Anchorhold settings: ${failure('config show', result)}` };
  }
  const raw = parseRecord(result.stdout);
  return { raw, error: raw === null ? 'reading Anchorhold settings: anchorhold printed unreadable output' : null };
}

export async function saveAnchorholdSettings(
  next: Record<string, unknown>,
  authorize: Authorize,
  exec: ExecInput = execInput('anchorhold'),
): Promise<AnchorholdSaved> {
  const saved = await checkAndSave(next, authorize, exec);
  if (saved.error === null) {
    appLogger.info('config', 'anchorhold saved', { reindex: saved.reindex });
  } else {
    appLogger.warn('config', 'anchorhold save failed', { error: saved.error });
  }
  return saved;
}

async function checkAndSave(
  next: Record<string, unknown>,
  authorize: Authorize,
  exec: ExecInput,
): Promise<AnchorholdSaved> {
  const current = await readAnchorholdSettings(exec);
  if (current.raw === null) {
    return { error: current.error, reindex: false };
  }
  const risks = anchorholdRisks(current.raw, next);
  try {
    if (risks.length > 0 && !(await authorize(risks))) {
      return { error: 'authorizing settings change: not authorized', reindex: false };
    }
  } catch (err) {
    return { error: errorText(err), reindex: false };
  }
  const result = await exec(['config', 'set'], JSON.stringify(next), TIMEOUT_MS);
  if (result.code !== 0) {
    return { error: `saving Anchorhold settings: ${failure('config set', result)}`, reindex: false };
  }
  return { error: null, reindex: parseRecord(result.stdout)?.reindex === true };
}
