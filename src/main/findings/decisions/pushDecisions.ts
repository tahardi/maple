import { join } from 'node:path';
import { errorText } from '@shared/errors/errorText';
import type { Runner } from '@main/remote/runner';
import { writeAtomic } from '@main/remote/writeAtomic';
import type { StoredDecision } from './storedDecision';

const KEY = /^[A-Z][A-Z0-9]*-\d+$/;

export async function pushDecisions(
  runner: Runner,
  dir: string,
  key: string,
  decisions: readonly StoredDecision[],
): Promise<void> {
  if (!KEY.test(key)) {
    throw new Error(`pushing decisions: bad card key ${key}`);
  }

  const name = `${key}.json`;
  try {
    await writeAtomic(runner, join(dir, name), JSON.stringify(decisions, null, 2));
  } catch (err) {
    throw new Error(`pushing decisions: ${name}: ${errorText(err)}`);
  }
}
