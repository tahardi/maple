import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LocalRunner } from '@main/remote/localRunner';
import { fakeRunner } from '@main/testing/fakeRunner';
import { buildRepo, gitIn, gitOut } from '../testRepo';
import { createCardWorktree } from './createCardWorktree';

describe('createCardWorktree', () => {
  const runner = new LocalRunner();
  let root: string;
  let repo: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'maple-git-'));
    buildRepo(root);
    repo = join(root, 'repo');
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  test('creates the worktree on a new branch from origin/main', async () => {
    // given
    const path = join(root, 'wts', 'repo-mpl-7-thing');
    // when
    const created = await createCardWorktree(runner, { repo, path, branch: 'mpl-7-thing' });
    // then
    expect(created).toBe(true);
    expect(gitOut(path, 'branch', '--show-current')).toBe('mpl-7-thing');
    expect(gitOut(repo, 'for-each-ref', '--format=%(upstream)', 'refs/heads/mpl-7-thing')).toBe('');
  });

  test('creates the worktree from the given start point', async () => {
    // given
    const path = join(root, 'wts', 'maple-beta');
    gitIn(repo, 'checkout', '-b', 'beta');
    gitIn(repo, 'commit', '--allow-empty', '-m', 'beta only');
    gitIn(repo, 'push', 'origin', 'beta');
    gitIn(repo, 'checkout', 'main');
    gitIn(repo, 'branch', '-D', 'beta');
    // when
    const created = await createCardWorktree(runner, { repo, path, branch: 'beta' }, 'origin/beta');
    // then
    expect(created).toBe(true);
    expect(gitOut(path, 'branch', '--show-current')).toBe('beta');
    expect(gitOut(path, 'rev-parse', 'HEAD')).toBe(gitOut(repo, 'rev-parse', 'origin/beta'));
  });

  test('checks out the branch when it already exists', async () => {
    // given
    const path = join(root, 'wts', 'repo-mpl-7-thing');
    gitIn(repo, 'branch', '--no-track', 'mpl-7-thing', 'origin/main');
    // when
    const created = await createCardWorktree(runner, { repo, path, branch: 'mpl-7-thing' });
    // then
    expect(created).toBe(true);
    expect(gitOut(path, 'branch', '--show-current')).toBe('mpl-7-thing');
  });

  test('leaves an existing worktree alone', async () => {
    // given
    const path = join(root, 'wts', 'maple-mpl-1-feature');
    // when
    const created = await createCardWorktree(runner, { repo, path, branch: 'mpl-1-other' });
    // then
    expect(created).toBe(false);
    expect(gitOut(path, 'branch', '--show-current')).toBe('feature');
  });

  test('fails when the branch is checked out in another worktree', async () => {
    // given
    const path = join(root, 'wts', 'repo-mpl-1-again');
    // when
    const run = createCardWorktree(runner, { repo, path, branch: 'feature' });
    // then
    await expect(run).rejects.toThrow(/^creating worktree: running git worktree add /);
    expect(existsSync(path)).toBe(false);
  });

  test('names the existence check when it fails', async () => {
    // given
    const exec = vi.fn(() => Promise.reject(new Error('running command: timing out after 30000ms')));
    const path = join(root, 'wts', 'repo-mpl-7-thing');
    // when
    const run = createCardWorktree(fakeRunner({ exec }), { repo, path, branch: 'mpl-7-thing' });
    // then
    await expect(run).rejects.toThrow(`creating worktree: checking ${path}: running command: timing out after 30000ms`);
  });

  test('fails with the git error when the repo is not a repo', async () => {
    // given
    const path = join(root, 'wts', 'repo-mpl-7-thing');
    // when
    const run = createCardWorktree(runner, { repo: join(root, 'missing'), path, branch: 'mpl-7-thing' });
    // then
    await expect(run).rejects.toThrow(/^creating worktree: running git fetch origin: /);
    expect(existsSync(path)).toBe(false);
  });
});
