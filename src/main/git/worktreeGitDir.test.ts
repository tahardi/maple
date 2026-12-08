import { cpSync, mkdirSync, mkdtempSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LocalRunner } from '@main/remote/localRunner';
import { fakeRunner } from '@main/testing/fakeRunner';
import { buildRepo, gitIn } from './testRepo';
import { worktreeGitDir } from './worktreeGitDir';

type Built = { root: string; worktree: string; gitFolder: string; outside: () => string };

function relink(worktree: string, gitFolder: string): void {
  rmSync(join(worktree, '.git'));
  writeFileSync(join(worktree, '.git'), `gitdir: ${gitFolder}\n`);
}

function copyTo(built: Built, dest: string): void {
  cpSync(built.gitFolder, dest, { recursive: true });
  relink(built.worktree, dest);
}

describe('worktreeGitDir', () => {
  const runner = new LocalRunner();
  let root: string;
  let worktree: string;
  let extra: string[];

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'maple-link-'));
    worktree = buildRepo(root);
    extra = [];
  });

  afterEach(() => {
    rmSync(root, { recursive: true, force: true });
    for (const dir of extra) {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  function built(): Built {
    return {
      root,
      worktree,
      gitFolder: join(root, 'repo', '.git', 'worktrees', 'maple-mpl-1-feature'),
      outside: () => {
        const dir = mkdtempSync(join(tmpdir(), 'evil-'));
        extra.push(dir);
        return dir;
      },
    };
  }

  test('returns the git folder of a worktree its repo made', async () => {
    // given
    const want = {
      gitDir: realpathSync(join(root, 'repo', '.git', 'worktrees', 'maple-mpl-1-feature')),
      commonDir: realpathSync(join(root, 'repo', '.git')),
    };

    // when
    const got = await worktreeGitDir(runner, worktree);

    // then
    expect(got).toEqual(want);
  });

  test('accepts a worktree linked with relative paths', async () => {
    // given
    const b = built();
    writeFileSync(join(worktree, '.git'), 'gitdir: ../../repo/.git/worktrees/maple-mpl-1-feature\n');
    writeFileSync(join(b.gitFolder, 'gitdir'), '../../../../wts/maple-mpl-1-feature/.git\n');

    // when
    const got = await worktreeGitDir(runner, worktree);

    // then
    expect(got.gitDir).toBe(realpathSync(b.gitFolder));
  });

  test.each([
    {
      name: '.git is a folder',
      change: (b: Built) => {
        rmSync(join(b.worktree, '.git'));
        gitIn(b.worktree, 'init', '-b', 'main');
      },
      want: '.git is not a link file',
    },
    {
      name: '.git is a symlink',
      change: (b: Built) => {
        const target = join(b.root, 'link-target');
        writeFileSync(target, `gitdir: ${b.gitFolder}\n`);
        rmSync(join(b.worktree, '.git'));
        symlinkSync(target, join(b.worktree, '.git'));
      },
      want: '.git is not a link file',
    },
    {
      name: 'link names a copy of its git folder outside the repo',
      change: (b: Built) => {
        copyTo(b, join(b.outside(), 'g'));
      },
      want: 'is not inside a repo next to',
    },
    {
      name: 'link names a git folder inside the worktrees folder',
      change: (b: Built) => {
        copyTo(b, join(b.root, 'wts', 'other', '.git', 'worktrees', 'x'));
      },
      want: 'is not inside a repo next to',
    },
    {
      name: "link names a repo planted inside another repo's git folder",
      change: (b: Built) => {
        copyTo(b, join(b.root, 'repo', '.git', 'evil', '.git', 'worktrees', 'x'));
      },
      want: 'is not inside a repo next to',
    },
    {
      name: 'git folder is a symlink out of the repo',
      change: (b: Built) => {
        const dest = join(b.outside(), 'g');
        renameSync(b.gitFolder, dest);
        symlinkSync(dest, b.gitFolder);
      },
      want: 'is not inside a repo next to',
    },
    {
      name: 'record names another folder',
      change: (b: Built) => {
        mkdirSync(join(b.root, 'elsewhere'));
        writeFileSync(join(b.gitFolder, 'gitdir'), `${join(b.root, 'elsewhere', '.git')}\n`);
      },
      want: 'records',
    },
    {
      name: 'common folder names another folder',
      change: (b: Built) => {
        const other = join(b.root, 'other');
        mkdirSync(other);
        gitIn(other, 'init', '-b', 'main');
        writeFileSync(join(b.gitFolder, 'commondir'), `${join(other, '.git')}\n`);
      },
      want: 'shares',
    },
    {
      name: '.git names a missing folder',
      change: (b: Built) => {
        relink(b.worktree, join(b.root, 'missing'));
      },
      want: '.git names no git folder',
    },
    {
      name: 'link names a repo that is the worktrees folder',
      change: (b: Built) => {
        copyTo(b, join(b.root, 'wts', '.git', 'worktrees', 'x'));
      },
      want: 'is not inside a repo next to',
    },
    {
      name: 'git folder has no common folder record',
      change: (b: Built) => {
        rmSync(join(b.gitFolder, 'commondir'));
      },
      want: 'shares nothing',
    },
  ])('refuses a worktree whose $name', async ({ change, want }) => {
    // given
    change(built());
    const prefix = `checking worktree link: ${realpathSync(worktree)}: `;

    // when
    const got = worktreeGitDir(runner, worktree);

    // then
    await expect(got).rejects.toThrow(prefix);
    await expect(got).rejects.toThrow(want);
  });

  test('names the worktree when the link read prints nothing', async () => {
    // given
    const exec = vi.fn().mockResolvedValue({ stdout: '', stderr: '', code: 0 });

    // when
    const got = worktreeGitDir(fakeRunner({ exec }), '/home/dev/wts/x');

    // then
    await expect(got).rejects.toThrow('checking worktree link: /home/dev/wts/x: .git is not a link file');
  });

  test('throws the runner stderr when the link read fails', async () => {
    // given
    const exec = vi.fn().mockResolvedValue({ stdout: '', stderr: 'boom\n', code: 1 });

    // when
    const got = worktreeGitDir(fakeRunner({ exec }), '/home/dev/wts/x');

    // then
    await expect(got).rejects.toThrow('checking worktree link: /home/dev/wts/x: boom');
  });
});
