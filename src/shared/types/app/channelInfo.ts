import type { Channel } from './channel';

export type ChannelInfo = {
  channel: Channel;
  version: string;
  sha: string;
  built: string;
  switchable: boolean;
  reason: string | null;
  host: boolean;
};
