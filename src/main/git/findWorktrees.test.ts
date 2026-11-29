import { mkdirSync, mkdtempSync, rmSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LocalRunner } from '@main/remote/localRunner';
import { fakeRunner } from '@main/testing/fakeRunner';
import { findWorktrees } from './findWorktrees';
import { buildRepo } from './testRepo';

describe('findWorktrees', () => {
  const runner = new LocalRunner();
  let root: string;
  let worktree: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'maple-git-'));
    worktree = buildRepo(root);
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  test('findWorktrees lists every worktree dir for the card key', async () => {
    // given
    const worktreesDir = join(root, 'wts');
    // when
    const found = await findWorktrees(runner, worktreesDir, 'MPL-1');
    // then
    expect(found).toEqual([worktree]);
  });

  test('findWorktrees lists the newest worktree first', async () => {
    // given
    const worktreesDir = join(root, 'wts');
    const other = join(worktreesDir, 'other-mpl-1-x');
    mkdirSync(other);
    const later = new Date(Date.now() + 60_000);
    utimesSync(other, later, later);
    // when
    const found = await findWorktrees(runner, worktreesDir, 'MPL-1');
    // then
    expect(found).toEqual([other, worktree]);
  });

  test('findWorktrees returns no dirs when none match the key', async () => {
    // given
    const worktreesDir = join(root, 'wts');
    // when
    const found = await findWorktrees(runner, worktreesDir, 'MPL-2');
    // then
    expect(found).toEqual([]);
  });

  test('findWorktrees reads names and times from one find call', async () => {
    // given
    const exec = vi.fn().mockResolvedValue({
      stdout: 'maple-mpl-1-a\x00100.5\x00maple-mpl-2-b\x00200.25\x00',
      stderr: '',
      code: 0,
    });
    const fake = fakeRunner({ exec });
    // when
    const found = await findWorktrees(fake, '/home/dev/wts', 'MPL-2');
    // then
    expect(found).toEqual(['/home/dev/wts/maple-mpl-2-b']);
    expect(exec).toHaveBeenCalledTimes(1);
    expect(exec).toHaveBeenCalledWith([
      'find',
      '/home/dev/wts',
      '-mindepth',
      '1',
      '-maxdepth',
      '1',
      '-type',
      'd',
      '-printf',
      '%f\\0%T@\\0',
    ]);
  });

  test('findWorktrees throws when the worktrees dir is missing', async () => {
    // given
    const exec = vi.fn().mockResolvedValue({ stdout: '', stderr: "find: '/x': No such file or directory\n", code: 1 });
    const fake = fakeRunner({ exec });
    // when
    const found = findWorktrees(fake, '/x', 'MPL-1');
    // then
    await expect(found).rejects.toThrow("finding worktrees: find: '/x': No such file or directory");
  });
});
