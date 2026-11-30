import { join } from 'node:path';
import type { FindingsFile } from '@shared/types/findings/findingsFile';
import { errorText } from '@shared/errors/errorText';
import type { Runner } from '@main/remote/runner';
import { statPaths } from '@main/remote/statPaths';
import { MAX_BYTES } from '@main/util/paths';
import { findingsSchema } from './findingsSchema';

const KEY = /^[A-Z][A-Z0-9]*-\d+$/;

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
  const info = (await statPaths(runner, dir, [path])).get(path);
  if (info === undefined) {
    return null;
  }

  if (info.type !== 'f') {
    throw new Error(`reading findings: ${name} is not a regular file`);
  }

  if (info.size > MAX_BYTES) {
    throw new Error(`reading findings: ${name} is over 2 MB`);
  }

  let text: string;
  try {
    text = (await runner.readFile(path)).toString('utf8');
  } catch (err) {
    throw new Error(`reading findings: ${name}: ${errorText(err)}`);
  }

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
