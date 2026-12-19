import type { Channel } from '@shared/types/app/channel';

export function rememberBeta(
  running: Channel,
  saved: Channel,
  save: (channel: Channel) => Promise<void>,
): Promise<void> {
  return running === 'beta' && saved !== 'beta' ? save('beta') : Promise.resolve();
}
