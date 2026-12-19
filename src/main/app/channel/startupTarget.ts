import type { Channel } from '@shared/types/app/channel';
import { betaTarget, type LaunchTarget } from './channelTargets';

export function startupTarget(
  running: Channel,
  saved: Channel,
  argv: readonly string[],
  worktreesDir: string | null,
  home: string,
  exists: (path: string) => boolean,
): LaunchTarget | null {
  if (running !== 'release' || saved !== 'beta' || argv.includes('--release') || worktreesDir === null) {
    return null;
  }
  const target = betaTarget(worktreesDir, home);
  return exists(target.execPath) ? target : null;
}
