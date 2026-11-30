import { join } from 'node:path';
import type { FindingsFile } from '@shared/types/findings/findingsFile';
import type { Runner } from '@main/remote/runner';
import { MAX_BYTES } from '@main/util/paths';
import { findingsSchema } from './findingsSchema';

const KEY = /^[A-Z][A-Z0-9]*-\d+$/;
const MISSING = 3;
const IRREGULAR = 4;
const TOO_BIG = 5;

const READ_SCRIPT = [
  'p=$1',
  'max=$2',
  `if [ ! -e "$p" ] && [ ! -L "$p" ]; then exit ${String(MISSING)}; fi`,
  `if [ -L "$p" ] || [ ! -f "$p" ]; then exit ${String(IRREGULAR)}; fi`,
  'exec 3< "$p" || exit 1',
  'here=$(stat -c %d:%i -- "$p") || exit 1',
  'opened=$(stat -L -c %d:%i /dev/fd/3) || exit 1',
  `if [ "$here" != "$opened" ] || [ ! -f /dev/fd/3 ]; then exit ${String(IRREGULAR)}; fi`,
  'size=$(stat -L -c %s /dev/fd/3) || exit 1',
  `if [ "$size" -gt "$max" ]; then exit ${String(TOO_BIG)}; fi`,
  'head -c "$max" <&3',
].join('\n');

function versionOf(data: unknown): unknown {
  return typeof data === 'object' && data !== null && 'version' in data ? data.version : null;
}

export async function readFindings(runner: Runner, dir: string, key: string): Promise<FindingsFile | null> {
  return (await readFindingsWithJson(runner, dir, key))?.file ?? null;
}

export async function readFindingsWithJson(
  runner: Runner,
  dir: string,
  key: string,
): Promise<{ file: FindingsFile; json: unknown } | null> {
  if (!KEY.test(key)) {
    throw new Error(`reading findings: bad card key ${key}`);
  }
  const name = `${key}.json`;
  const path = join(dir, name);
  const result = await runner.exec(['sh', '-c', READ_SCRIPT, 'sh', path, String(MAX_BYTES)]);
  if (result.code === MISSING) {
    return null;
  }

  if (result.code === IRREGULAR) {
    throw new Error(`reading findings: ${name} is not a regular file`);
  }

  if (result.code === TOO_BIG) {
    throw new Error(`reading findings: ${name} is over 2 MB`);
  }

  if (result.code !== 0) {
    throw new Error(`reading findings: ${name}: ${result.stderr.trim()}`);
  }

  const text = result.stdout;
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`reading findings: ${name}: not valid JSON`);
  }
  const version = versionOf(data);
  if (typeof version === 'number' && version > 1) {
    throw new Error(`reading findings: ${name} is from a newer Maple`);
  }
  const parsed = findingsSchema.safeParse(data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(`reading findings: ${name}: ${issue.path.join('.')}: ${issue.message}`);
  }
  return { file: parsed.data, json: data };
}
