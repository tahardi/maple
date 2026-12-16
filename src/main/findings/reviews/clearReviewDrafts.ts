import { join } from 'node:path';
import { errorText } from '@shared/errors/errorText';
import type { ReviewDrafts } from '@shared/types/reviews/reviewDrafts';
import type { Runner } from '@main/remote/runner';
import { writeAtomic } from '@main/remote/writeAtomic';

const KEY = /^[A-Z][A-Z0-9]*-\d+$/;

export async function clearReviewDrafts(runner: Runner, dir: string, drafts: ReviewDrafts): Promise<void> {
  if (!KEY.test(drafts.card)) {
    throw new Error(`clearing review drafts: bad card key ${drafts.card}`);
  }
  const name = `${drafts.card}.json`;
  try {
    await writeAtomic(
      runner,
      join(dir, 'reviews', name),
      JSON.stringify({ ...drafts, summary: '', comments: [] }, null, 2),
    );
  } catch (err) {
    throw new Error(`clearing review drafts: ${name}: ${errorText(err)}`);
  }
}
