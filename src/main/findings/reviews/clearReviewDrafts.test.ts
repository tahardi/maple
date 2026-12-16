import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import type { ReviewDrafts } from '@shared/types/reviews/reviewDrafts';
import { LocalRunner } from '@main/remote/localRunner';
import { clearReviewDrafts } from './clearReviewDrafts';
import { readReviewDrafts } from './readReviewDrafts';

const drafts: ReviewDrafts = {
  version: 1,
  card: 'MPL-526',
  headSha: 'a'.repeat(40),
  summary: 'Looks close.',
  comments: [{ id: 'c1', path: 'src/a.ts', line: 3, body: 'Check it.', kind: 'review', severity: null }],
};

describe('clearReviewDrafts', () => {
  let dir = '';
  const runner = new LocalRunner();

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'maple-clear-reviews-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test('empties the summary and comments and keeps the head', async () => {
    // given
    await mkdir(join(dir, 'reviews'));
    // when
    await clearReviewDrafts(runner, dir, drafts);
    // then
    expect(await readReviewDrafts(runner, dir, 'MPL-526')).toEqual({ ...drafts, summary: '', comments: [] });
  });

  test('rejects a bad card key', async () => {
    // given
    const bad = { ...drafts, card: 'mpl-526' };
    // when
    const clear = clearReviewDrafts(runner, dir, bad);
    // then
    await expect(clear).rejects.toThrow('clearing review drafts: bad card key mpl-526');
  });

  test('names the file when the write fails', async () => {
    // given
    const missing = join(dir, 'missing');
    // when
    const clear = clearReviewDrafts(runner, missing, drafts);
    // then
    await expect(clear).rejects.toThrow(/^clearing review drafts: MPL-526\.json: writing /);
  });
});
