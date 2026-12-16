import type { ReviewDrafts } from '@shared/types/reviews/reviewDrafts';

export function hasReviewDrafts(drafts: ReviewDrafts | null): drafts is ReviewDrafts {
  return drafts !== null && (drafts.summary.trim() !== '' || drafts.comments.length > 0);
}
