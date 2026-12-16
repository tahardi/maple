import { hasReviewDrafts } from '@shared/reviews/hasReviewDrafts';
import type { Fetched } from '@shared/types/app/fetched';
import type { PrInfo } from '@shared/types/github/prInfo';
import type { ReviewDrafts } from '@shared/types/reviews/reviewDrafts';
import type { ReviewEvent } from '@shared/types/reviews/reviewEvent';
import type { Dot } from '@shared/types/tabs/dot';

type SubmitBlockerInput = {
  dot: Dot;
  pr: PrInfo | null;
  drafts: Fetched<ReviewDrafts>;
  event: ReviewEvent;
};

export function submitBlocker({ dot, pr, drafts, event }: SubmitBlockerInput): string | null {
  if (drafts.error !== null) {
    return 'Drafts file has errors';
  }
  if (!hasReviewDrafts(drafts.data)) {
    return 'No review drafts';
  }
  if (dot === 'working') {
    return 'Claude is working';
  }
  if (pr?.state !== 'OPEN') {
    return 'No open PR';
  }
  if (pr.headSha !== drafts.data.headSha) {
    return 'PR has new commits since the review';
  }
  return event === 'REQUEST_CHANGES' && drafts.data.summary.trim() === '' ? 'Request changes needs a summary' : null;
}
