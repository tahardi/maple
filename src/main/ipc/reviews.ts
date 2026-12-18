import { z } from 'zod';
import type { Fetched } from '@shared/types/app/fetched';
import type { ReviewDrafts } from '@shared/types/reviews/reviewDrafts';
import { errorText } from '@shared/errors/errorText';
import { appLogger, type Logger } from '@main/app/log/log';
import { pollReviewDrafts } from '@main/review/drafts/pollReviewDrafts';
import { readReviewDrafts } from '@main/review/drafts/readReviewDrafts';
import type { IpcDeps } from './index';
import { tabIdArg } from './args';
import { emit } from './emit';
import { handle } from './handle';

export function registerReviews({ sessions, window, reviewsDir, runner }: IpcDeps, logger: Logger = appLogger): void {
  try {
    pollReviewDrafts(runner, reviewsDir, () => {
      emit(window(), 'reviews', 'onChanged');
    });
  } catch (err) {
    logger.warn('reviews', 'failed', { operation: 'pollReviewDrafts', args: [reviewsDir], error: errorText(err) });
  }

  handle('reviews', 'drafts', z.tuple([tabIdArg]), async (tabId): Promise<Fetched<ReviewDrafts>> => {
    const key = sessions.get(tabId)?.cardKey ?? null;
    if (key === null) {
      return { data: null, error: null, fetchedAt: null };
    }
    try {
      const data = await readReviewDrafts(runner, reviewsDir, key);
      return { data, error: null, fetchedAt: new Date().toISOString() };
    } catch (err) {
      const error = errorText(err);
      logger.warn('reviews', 'failed', { operation: 'reviews:drafts', tabId, error });
      return { data: null, error, fetchedAt: null };
    }
  });
}
