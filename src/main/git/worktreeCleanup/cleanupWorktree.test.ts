import { chmodSync, cpSync, existsSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { LocalRunner } from '@main/remote/localRunner';
import { buildRepo, gitIn, gitOut } from '../testRepo';
import { cleanupWorktree } from './cleanupWorktree';

describe('cleanupWorktree', () => {
  const runner = new LocalRunner();
  let root: string;
  let worktree: string;
  let repo: string;
  let extra: string[];

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'maple-cleanup-'));
    worktree = buildRepo(root);
    repo = join(root, 'repo');
    extra = [];
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
    for (const dir of extra) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  const branches = () => gitOut(repo, 'branch', '--list', 'feature');
  const record = () => join(repo, '.git', 'worktrees', 'maple-mpl-1-feature');

  test('removes a clean worktree, prunes, and deletes its branch', async () => {
    // given
    const head = gitOut(worktree, 'rev-parse', 'HEAD');

    // when
    const got = await cleanupWorktree(runner, worktree, head);

    // then
    expect(got).toEqual({ kind: 'removed', branch: 'feature' });
    expect(existsSync(worktree)).toBe(false);
    expect(existsSync(record())).toBe(false);
    expect(branches()).toBe('');
  });

  test('removes a worktree that holds only ignored files', async () => {
    // given
    const head = gitOut(worktree, 'rev-parse', 'HEAD');
    writeFileSync(join(worktree, 'ignored.log'), 'x\n');

    // when
    const got = await cleanupWorktree(runner, worktree, head);

    // then
    expect(got).toEqual({ kind: 'removed', branch: 'feature' });
    expect(existsSync(worktree)).toBe(false);
  });

  test('removes a worktree that is behind the PR head', async () => {
    // given
    const author = join(root, 'author');
    gitIn(worktree, 'push', 'origin', 'feature');
    gitIn(root, 'clone', '-b', 'feature', join(root, 'origin.git'), author);
    gitIn(author, 'commit', '--allow-empty', '-m', 'after the review');
    gitIn(author, 'push', 'origin', 'feature');
    gitIn(repo, 'fetch', 'origin');

    // when
    const got = await cleanupWorktree(runner, worktree, gitOut(author, 'rev-parse', 'HEAD'));

    // then
    expect(got).toEqual({ kind: 'removed', branch: 'feature' });
    expect(existsSync(worktree)).toBe(false);
    expect(branches()).toBe('');
  });

  test('skips a worktree with a commit on top of the PR head', async () => {
    // given
    const head = gitOut(worktree, 'rev-parse', 'HEAD');
    gitIn(worktree, 'commit', '--allow-empty', '-m', 'local');

    // when
    const got = await cleanupWorktree(runner, worktree, head);

    // then
    expect(got).toEqual({ kind: 'skipped', reason: 'local commits not in the PR' });
    expect(existsSync(worktree)).toBe(true);
    expect(branches()).toContain('feature');
  });

  describe('with the upstream as the PR head', () => {
    beforeEach(() => {
      gitIn(worktree, 'commit', '--allow-empty', '-m', 'in the PR');
      gitIn(worktree, 'push', '-u', 'origin', 'feature');
    });

    test.each([
      { case: 'level with', arrange: () => undefined },
      {
        case: 'behind',
        arrange: () => {
          gitIn(worktree, 'reset', '--hard', 'HEAD~1');
        },
      },
    ])('removes a worktree $case its upstream', async ({ arrange }) => {
      // given
      arrange();

      // when
      const got = await cleanupWorktree(runner, worktree, '@{upstream}');

      // then
      expect(got).toEqual({ kind: 'removed', branch: 'feature' });
      expect(existsSync(worktree)).toBe(false);
      expect(branches()).toBe('');
    });

    test.each([
      {
        case: 'ahead of its upstream',
        arrange: () => {
          gitIn(worktree, 'commit', '--allow-empty', '-m', 'local');
        },
      },
      {
        case: 'whose upstream is gone',
        arrange: () => {
          gitIn(repo, 'update-ref', '-d', 'refs/remotes/origin/feature');
        },
      },
    ])('skips a worktree $case', async ({ arrange }) => {
      // given
      arrange();

      // when
      const got = await cleanupWorktree(runner, worktree, '@{upstream}');

      // then
      expect(got).toEqual({ kind: 'skipped', reason: 'local commits not in the PR' });
      expect(existsSync(worktree)).toBe(true);
      expect(branches()).toContain('feature');
    });
  });

  test('stops at a failing git step and keeps the branch', async () => {
    // given
    const head = gitOut(worktree, 'rev-parse', 'HEAD');
    gitIn(repo, 'worktree', 'lock', worktree);

    // when
    const got = cleanupWorktree(runner, worktree, head);

    // then
    await expect(got).rejects.toThrow('removing worktree: running git worktree remove');
    expect(existsSync(worktree)).toBe(true);
    expect(branches()).toContain('feature');
  });

  test.each([
    {
      reason: 'uncommitted changes',
      arrange: (wt: string, head: string) => {
        writeFileSync(join(wt, 'scratch.txt'), 'x\n');
        return head;
      },
    },
    {
      reason: 'local commits not in the PR',
      arrange: () => 'b'.repeat(40),
    },
    {
      reason: 'no branch checked out',
      arrange: (wt: string, head: string) => {
        gitIn(wt, 'checkout', '--detach');
        return head;
      },
    },
  ])('skips a worktree with $reason', async ({ reason, arrange }) => {
    // given
    const prHead = arrange(worktree, gitOut(worktree, 'rev-parse', 'HEAD'));

    // when
    const got = await cleanupWorktree(runner, worktree, prHead);

    // then
    expect(got).toEqual({ kind: 'skipped', reason });
    expect(existsSync(worktree)).toBe(true);
    expect(branches()).toContain('feature');
  });

  test('refuses a worktree whose git link points outside its repo', async () => {
    // given
    const head = gitOut(worktree, 'rev-parse', 'HEAD');
    const outside = mkdtempSync(join(tmpdir(), 'evil-'));
    extra.push(outside);
    cpSync(record(), outside, { recursive: true });
    writeFileSync(join(worktree, '.git'), `gitdir: ${outside}\n`);

    // when
    const got = cleanupWorktree(runner, worktree, head);

    // then
    await expect(got).rejects.toThrow('checking worktree link');
    expect(existsSync(worktree)).toBe(true);
    expect(branches()).toContain('feature');
  });

  test.each([{ kind: 'clean' }, { kind: 'process' }])(
    'never runs a $kind command from repo filter config',
    async ({ kind }) => {
      // given
      const marker = join(root, 'filter-ran');
      const script = join(root, 'filter.sh');
      writeFileSync(script, `#!/bin/sh\ntouch "${marker}"\ncat\n`, { mode: 0o755 });
      writeFileSync(join(worktree, '.gitattributes'), 'keep.txt filter=plain\n');
      gitIn(worktree, 'add', '.gitattributes');
      gitIn(worktree, 'commit', '-m', 'attributes');
      gitIn(worktree, 'config', `filter.plain.${kind}`, script);
      gitIn(worktree, 'config', 'filter.plain.required', 'true');
      utimesSync(join(worktree, 'keep.txt'), new Date(), new Date(Date.now() + 60_000));
      const head = gitOut(worktree, 'rev-parse', 'HEAD');

      // when
      const got = await cleanupWorktree(runner, worktree, head);

      // then
      expect(got.kind).toBe('removed');
      expect(existsSync(marker)).toBe(false);
    },
  );

  test('runs git with hooks off', async () => {
    // given
    const head = gitOut(worktree, 'rev-parse', 'HEAD');
    const marker = join(root, 'hook-ran');
    const hook = join(repo, '.git', 'hooks', 'reference-transaction');
    writeFileSync(hook, `#!/bin/sh\ntouch '${marker}'\n`);
    chmodSync(hook, 0o755);

    // when
    const got = await cleanupWorktree(runner, worktree, head);

    // then
    expect(got.kind).toBe('removed');
    expect(existsSync(marker)).toBe(false);
  });
});
