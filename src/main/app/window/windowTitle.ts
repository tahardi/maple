import { basename, dirname, join, resolve } from 'node:path';

export function windowTitle(env: NodeJS.ProcessEnv): string {
  const where = env.MAPLE_LOCAL_RUNNER === '1' ? 'Host' : 'VM';
  const dir = env.MAPLE_CONFIG_DIR;
  if (!dir || (env.HOME && dirname(resolve(dir)) === join(env.HOME, '.config'))) {
    return `Maple (${where})`;
  }
  if (basename(dir) === '.maple-try') {
    return `Maple (${where}, try: ${basename(dirname(dir))})`;
  }
  return `Maple (${where}, config: ${dir})`;
}
