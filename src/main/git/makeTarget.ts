import { join } from 'node:path';
import type { Runner } from '@main/remote/runner';
import { statPaths } from '@main/remote/statPaths';
import { MAX_BYTES } from '@main/util/paths';

export async function hasTryTarget(runner: Runner, dir: string): Promise<boolean> {
  const info = (await statPaths(runner, dir, ['Makefile'])).get('Makefile');
  if (info === undefined || info.type !== 'f' || info.size > MAX_BYTES) {
    return false;
  }

  const text = (await runner.readFile(join(dir, 'Makefile'))).toString('utf8');
  return /^try\s*::?(?![:=])/m.test(text);
}
