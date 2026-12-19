import { basename, dirname, join, resolve } from 'node:path';

export function windowTitle(env: NodeJS.ProcessEnv, vm: boolean): string {
  const where = env.MAPLE_LOCAL_RUNNER === '1' && !vm ? 'Host' : 'VM';
  const dir = env.MAPLE_CONFIG_DIR;
  if (!dir || (env.HOME !== undefined && dirname(resolve(dir)) === join(env.HOME, '.config'))) {
    return `Maple (${where})`;
  }
  if (basename(dir) === '.maple-try') {
    return `Maple (${where}, try: ${basename(dirname(dir))})`;
  }
  return `Maple (${where}, config: ${dir})`;
}
