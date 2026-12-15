import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Runner } from '@main/remote/runner';
import { cleanupWorktree } from '../worktreeCleanup/cleanupWorktree';
import { cleanupReview } from './cleanupReview';

vi.mock('../worktreeCleanup/cleanupWorktree', () => ({ cleanupWorktree: vi.fn() }));

const cleanup = vi.mocked(cleanupWorktree);

describe('cleanupReview', () => {
  const runner = {} as Runner;
  const review = '/wts/dig-days-dig-44-review';
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

  beforeEach(() => {
    vi.clearAllMocks();
    cleanup.mockResolvedValue({ kind: 'removed', branch: 'dig-44-offline-tiles' });
  });

  test('cleans only the review worktree with its upstream as the PR head', async () => {
    // given
    const worktrees = [review, '/wts/dig-days-dig-44-tiles'];
    // when
    await cleanupReview(runner, 'DIG-44', worktrees, logger);
    // then
    expect(cleanup.mock.calls).toEqual([[runner, review, '@{upstream}']]);
    expect(logger.info).toHaveBeenCalledWith(
      'worktree',
      `removed review worktree ${review} and branch dig-44-offline-tiles`,
    );
  });

  test('logs a kept review worktree with the reason', async () => {
    // given
    cleanup.mockResolvedValue({ kind: 'skipped', reason: 'uncommitted changes' });
    // when
    await cleanupReview(runner, 'DIG-44', [review], logger);
    // then
    expect(logger.info).toHaveBeenCalledWith('worktree', `kept review worktree ${review}: uncommitted changes`);
  });

  test('logs a failed cleanup at warn, cleans the rest, and does not throw', async () => {
    // given
    const other = '/wts/halo-dig-44-review';
    cleanup.mockRejectedValueOnce(new Error('busy'));
    // when
    const done = cleanupReview(runner, 'DIG-44', [review, other], logger);
    // then
    await expect(done).resolves.toBeUndefined();
    expect(logger.warn).toHaveBeenCalledWith('worktree', `removing review worktree ${review}: busy`);
    expect(logger.info).toHaveBeenCalledWith(
      'worktree',
      `removed review worktree ${other} and branch dig-44-offline-tiles`,
    );
  });
});
