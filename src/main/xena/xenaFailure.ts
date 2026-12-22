import { z } from 'zod';
import type { ExecResult } from '@main/util/execInput';
import { parseXena } from './parseXena';

const NOT_FOUND = 127;

const loggedSchema = z.object({ error: z.string() });

export function xenaFailure(result: ExecResult): string {
  if (result.code === 0) {
    return 'xena printed unreadable output';
  }
  if (result.code === NOT_FOUND) {
    return "xena is not installed or not on Maple's PATH";
  }
  if (result.stderr.startsWith('timing out after')) {
    return 'xena timed out';
  }
  const last = result.stderr
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .at(-1);
  if (last === undefined) {
    return `exit code ${String(result.code)}`;
  }
  return parseXena(loggedSchema, last)?.error ?? last;
}
