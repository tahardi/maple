import { join } from 'node:path';
import type { ReviewDrafts } from '@shared/types/reviews/reviewDrafts';
import { readVmFile } from '@main/remote/readVmFile';
import type { Runner } from '@main/remote/runner';
import { reviewDraftsSchema } from './reviewDraftsSchema';

const KEY = /^[A-Z][A-Z0-9]*-\d+$/;

function versionOf(data: unknown): unknown {
  return typeof data === 'object' && data !== null && 'version' in data ? data.version : null;
}

export async function readReviewDrafts(runner: Runner, dir: string, key: string): Promise<ReviewDrafts | null> {
  if (!KEY.test(key)) {
    throw new Error(`reading review drafts: bad card key ${key}`);
  }
  const name = `${key}.json`;
  const text = await readVmFile(runner, join(dir, 'reviews', name), 'reading review drafts');
  if (text === null) {
    return null;
  }

  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`reading review drafts: ${name}: not valid JSON`);
  }
  const version = versionOf(data);
  if (typeof version === 'number' && version > 1) {
    throw new Error(`reading review drafts: ${name} is from a newer Maple`);
  }
  const parsed = reviewDraftsSchema.safeParse(data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new Error(`reading review drafts: ${name}: ${issue.path.join('.')}: ${issue.message}`);
  }
  if (parsed.data.card !== key) {
    throw new Error(`reading review drafts: ${name} is for ${parsed.data.card}`);
  }
  return parsed.data;
}
