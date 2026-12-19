import type { Channel } from '@shared/types/app/channel';
import { betaTarget, type LaunchTarget } from './channelTargets';

export function startupTarget(
  running: Channel,
  saved: Channel,
  argv: readonly string[],
  home: string,
  exists: (path: string) => boolean,
): LaunchTarget | null {
  if (running !== 'release' || saved !== 'beta' || argv.includes('--release')) {
    return null;
  }
  const target = betaTarget(home);
  return exists(target.execPath) ? target : null;
}
