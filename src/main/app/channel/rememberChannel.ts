import type { Channel } from '@shared/types/app/channel';

export function rememberChannel(
  running: Channel,
  saved: Channel,
  argv: readonly string[],
  save: (channel: Channel) => Promise<void>,
): Promise<void> {
  const chosen = running === 'vibe' || argv.includes('--release') ? running : saved;
  return chosen === saved ? Promise.resolve() : save(chosen);
}
