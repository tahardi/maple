import type { DraftComment } from '@shared/types/reviews/draftComment';
import type { ReviewDrafts } from '@shared/types/reviews/reviewDrafts';

export function draftComment(overrides: Partial<DraftComment> = {}): DraftComment {
  return {
    id: 'c1',
    path: 'src/a.ts',
    line: 3,
    body: 'Check the length first.',
    kind: 'review',
    severity: null,
    ...overrides,
  };
}

export function reviewDrafts(comments: DraftComment[]): ReviewDrafts {
  return { version: 1, card: 'MPL-20', headSha: 'a'.repeat(40), summary: 'Looks close.', comments };
}
