import type { ExecResult } from '@main/util/execInput';

const NOT_FOUND = 127;

export function xenaFailure(result: ExecResult): string {
  if (result.code === 0) {
    return 'xena printed unreadable output';
  }
  if (result.code === NOT_FOUND) {
    return "xena is not installed or not on Maple's PATH";
  }
  const last = result.stderr
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .at(-1);
  return last ?? `exit code ${String(result.code)}`;
}
