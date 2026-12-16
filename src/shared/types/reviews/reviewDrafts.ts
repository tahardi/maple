import type { DraftComment } from './draftComment';

export type ReviewDrafts = {
  version: 1;
  card: string;
  headSha: string;
  summary: string;
  comments: DraftComment[];
};
