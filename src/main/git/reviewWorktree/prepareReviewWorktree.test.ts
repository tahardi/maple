import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LocalRunner } from '@main/remote/localRunner';
import { fakeRunner } from '@main/testing/fakeRunner';
import { buildRepo, gitIn, gitOut } from '../testRepo';
import { prepareReviewWorktree } from './prepareReviewWorktree';

describe('prepareReviewWorktree', () => {
  const runner = new LocalRunner();
  const branch = 'mpl-7-thing';
  let root: string;
  let repo: string;
  let path: string;
  let author: string;

  const pushCommit = (message: string): string => {
    gitIn(author, 'commit', '--allow-empty', '-m', message);
    gitIn(author, 'push', 'origin', branch);
    return gitOut(author, 'rev-parse', 'HEAD');
  };

  const rewriteCommit = (message: string): string => {
    gitIn(author, 'commit', '--amend', '--allow-empty', '-m', message);
    gitIn(author, 'push', '--force', 'origin', branch);
    return gitOut(author, 'rev-parse', 'HEAD');
  };

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'maple-review-'));
    buildRepo(root);
    repo = join(root, 'repo');
    path = join(root, 'wts', 'repo-mpl-7-review');
    author = join(root, 'author');
    gitIn(root, 'clone', join(root, 'origin.git'), author);
    gitIn(author, 'checkout', '-b', branch);
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
  });

  test('checks out the PR branch tracking origin in a new review worktree', async () => {
    // given
    const head = pushCommit('first');
    // when
    const result = await prepareReviewWorktree(runner, { repo, path, branch });
    // then
    expect(result).toBe('created');
    expect(gitOut(path, 'branch', '--show-current')).toBe(branch);
    expect(gitOut(path, 'rev-parse', '--symbolic-full-name', '@{upstream}')).toBe(`refs/remotes/origin/${branch}`);
    expect(gitOut(path, 'rev-parse', 'HEAD')).toBe(head);
  });

  test('fast-forwards an existing review worktree to the new PR head', async () => {
    // given
    pushCommit('first');
    await prepareReviewWorktree(runner, { repo, path, branch });
    const head = pushCommit('second');
    // when
    const result = await prepareReviewWorktree(runner, { repo, path, branch });
    // then
    expect(result).toBe('updated');
    expect(gitOut(path, 'rev-parse', 'HEAD')).toBe(head);
  });

  test.each([
    { case: 'since the last fetch', arrange: () => undefined },
    {
      case: 'and another card already fetched it',
      arrange: () => {
        gitIn(repo, 'fetch', 'origin');
      },
    },
  ])('moves a clean review worktree when the PR was force-pushed $case', async ({ arrange }) => {
    // given
    pushCommit('first');
    await prepareReviewWorktree(runner, { repo, path, branch });
    const head = rewriteCommit('rewritten');
    arrange();
    // when
    const result = await prepareReviewWorktree(runner, { repo, path, branch });
    // then
    expect(result).toBe('updated');
    expect(gitOut(path, 'rev-parse', 'HEAD')).toBe(head);
  });

  test.each([
    {
      work: 'uncommitted changes',
      arrange: () => {
        writeFileSync(join(path, 'keep.txt'), 'mine\n');
      },
    },
    {
      work: 'a local commit',
      arrange: () => {
        gitIn(path, 'commit', '--allow-empty', '-m', 'local');
      },
    },
  ])('keeps $work when the PR was force-pushed', async ({ arrange }) => {
    // given
    pushCommit('first');
    await prepareReviewWorktree(runner, { repo, path, branch });
    arrange();
    const head = gitOut(path, 'rev-parse', 'HEAD');
    const changes = gitOut(path, 'diff');
    rewriteCommit('rewritten');
    // when
    const run = prepareReviewWorktree(runner, { repo, path, branch });
    // then
    await expect(run).rejects.toThrow(/^updating review worktree: running git merge /);
    expect(gitOut(path, 'rev-parse', 'HEAD')).toBe(head);
    expect(gitOut(path, 'diff')).toBe(changes);
  });

  test('creates the review worktree from the branch when tags share its name', async () => {
    // given
    gitIn(author, 'tag', branch);
    gitIn(author, 'tag', `origin/${branch}`);
    gitIn(author, 'push', 'origin', '--tags');
    gitIn(repo, 'fetch', 'origin', '--tags');
    gitIn(author, 'commit', '--allow-empty', '-m', 'first');
    gitIn(author, 'push', 'origin', `refs/heads/${branch}`);
    // when
    const result = await prepareReviewWorktree(runner, { repo, path, branch });
    // then
    expect(result).toBe('created');
    expect(gitOut(path, 'rev-parse', 'HEAD')).toBe(gitOut(author, 'rev-parse', 'HEAD'));
  });

  test('updates the review worktree from the branch when a tag shares its name', async () => {
    // given
    pushCommit('first');
    await prepareReviewWorktree(runner, { repo, path, branch });
    gitIn(author, 'tag', branch);
    gitIn(author, 'push', 'origin', `refs/tags/${branch}`);
    gitIn(author, 'commit', '--allow-empty', '-m', 'second');
    gitIn(author, 'push', 'origin', `refs/heads/${branch}`);
    // when
    const result = await prepareReviewWorktree(runner, { repo, path, branch });
    // then
    expect(result).toBe('updated');
    expect(gitOut(path, 'rev-parse', 'HEAD')).toBe(gitOut(author, 'rev-parse', 'HEAD'));
  });

  test('fails when the branch already exists without the worktree', async () => {
    // given
    pushCommit('first');
    gitIn(repo, 'branch', '--no-track', branch, 'origin/main');
    // when
    const run = prepareReviewWorktree(runner, { repo, path, branch });
    // then
    await expect(run).rejects.toThrow(/^creating review worktree: running git worktree add /);
    expect(existsSync(path)).toBe(false);
  });

  test('fails when the existing worktree is on another branch', async () => {
    // given
    pushCommit('first');
    await prepareReviewWorktree(runner, { repo, path, branch });
    gitIn(path, 'checkout', '-b', 'other');
    // when
    const run = prepareReviewWorktree(runner, { repo, path, branch });
    // then
    await expect(run).rejects.toThrow(`updating review worktree: ${path} is on other, not ${branch}`);
  });

  test('fails when the path is a plain folder and leaves it alone', async () => {
    // given
    pushCommit('first');
    mkdirSync(path);
    // when
    const run = prepareReviewWorktree(runner, { repo, path, branch });
    // then
    await expect(run).rejects.toThrow(/^updating review worktree: checking worktree link: /);
    expect(existsSync(path)).toBe(true);
  });

  test('fails when the review worktree cannot fast-forward', async () => {
    // given
    pushCommit('first');
    await prepareReviewWorktree(runner, { repo, path, branch });
    gitIn(path, 'commit', '--allow-empty', '-m', 'local');
    const local = gitOut(path, 'rev-parse', 'HEAD');
    pushCommit('second');
    // when
    const run = prepareReviewWorktree(runner, { repo, path, branch });
    // then
    await expect(run).rejects.toThrow(/^updating review worktree: running git merge /);
    expect(gitOut(path, 'rev-parse', 'HEAD')).toBe(local);
  });

  test('names the existence check when it fails', async () => {
    // given
    const exec = vi.fn(() => Promise.reject(new Error('running command: timing out after 30000ms')));
    // when
    const run = prepareReviewWorktree(fakeRunner({ exec }), { repo, path, branch });
    // then
    await expect(run).rejects.toThrow(
      `creating review worktree: checking ${path}: running command: timing out after 30000ms`,
    );
  });
});
