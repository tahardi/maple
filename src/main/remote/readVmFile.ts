import { basename } from 'node:path';
import { MAX_BYTES } from '@main/util/paths';
import type { Runner } from './runner';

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

export async function readVmFile(runner: Runner, path: string, doing: string): Promise<string | null> {
  const name = basename(path);
  const result = await runner.exec(['sh', '-c', READ_SCRIPT, 'sh', path, String(MAX_BYTES)]);
  if (result.code === MISSING) {
    return null;
  }

  if (result.code === IRREGULAR) {
    throw new Error(`${doing}: ${name} is not a regular file`);
  }

  if (result.code === TOO_BIG) {
    throw new Error(`${doing}: ${name} is over 2 MB`);
  }

  if (result.code !== 0) {
    throw new Error(`${doing}: ${name}: ${result.stderr.trim()}`);
  }

  return result.stdout;
}
