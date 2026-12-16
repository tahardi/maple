import type { ChannelKind } from './mapleApi';
import type { DiffLines } from '../types/files/diffLines';
import type { FilePair } from '../types/files/filePair';
import type { Fetched } from '../types/app/fetched';
import type { PrHead } from '../types/github/prHead';
import type { PrInfo } from '../types/github/prInfo';
import type { PrSearch } from '../types/github/prSearch';
import type { Review } from '../types/github/review';
import type { ReviewComment } from '../types/github/reviewComment';
import type { ReviewDrafts } from '../types/reviews/reviewDrafts';
import type { ReviewEvent } from '../types/reviews/reviewEvent';

export type PrApi = {
  get(tabId: string): Promise<Fetched<PrInfo>>;
  search(tabId: string): Promise<PrSearch | null>;
  open(tabId: string): Promise<PrInfo[]>;
  approve(tabId: string, heads: readonly PrHead[]): Promise<void>;
  submitReview(tabId: string, event: ReviewEvent, shown: ReviewDrafts): Promise<void>;
  review(tabId: string): Promise<Fetched<Review>>;
  readFile(tabId: string, path: string, oldPath: string | null, baseSha: string, headSha: string): Promise<FilePair>;
  comment(
    tabId: string,
    path: string,
    startLine: number | null,
    line: number,
    body: string,
    headSha: string,
  ): Promise<void>;
  reply(tabId: string, commentId: number, body: string): Promise<void>;
  resolve(tabId: string, threadId: string, resolved: boolean): Promise<void>;
  comments(tabId: string): Promise<ReviewComment[]>;
  diffLines(tabId: string, baseSha: string, headSha: string): Promise<DiffLines>;
};

export const PR_CHANNELS = {
  get: 'invoke',
  search: 'invoke',
  open: 'invoke',
  approve: 'invoke',
  submitReview: 'invoke',
  review: 'invoke',
  readFile: 'invoke',
  comment: 'invoke',
  reply: 'invoke',
  resolve: 'invoke',
  comments: 'invoke',
  diffLines: 'invoke',
} as const satisfies { [M in keyof PrApi]: ChannelKind };
