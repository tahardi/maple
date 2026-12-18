import type { ChannelKind } from './mapleApi';
import type { Fetched } from '../types/app/fetched';
import type { Unsubscribe } from '../types/app/unsubscribe';
import type { ReviewDrafts } from '../types/reviews/reviewDrafts';

export type ReviewsApi = {
  drafts(tabId: string): Promise<Fetched<ReviewDrafts>>;
  onChanged(cb: () => void): Unsubscribe;
};

export const REVIEWS_CHANNELS = {
  drafts: 'invoke',
  onChanged: 'event',
} as const satisfies { [M in keyof ReviewsApi]: ChannelKind };
