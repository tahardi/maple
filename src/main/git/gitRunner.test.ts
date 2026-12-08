import { cpSync, existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LocalRunner } from '@main/remote/localRunner';
import { MAX_BUFFER } from '@main/remote/runner';
import { fakeRunner } from '@main/testing/fakeRunner';
import { runGit, showOrNull } from './gitRunner';
import { buildRepo, gitIn, linkOutput, markPartialClone } from './testRepo';

const LINK = linkOutput('/home/dev/wts/x', '/home/dev/repo/.git/worktrees/x', '/home/dev/repo');
const PINNED = [
  'GIT_DIR=/home/dev/repo/.git/worktrees/x',
  'GIT_COMMON_DIR=/home/dev/repo/.git',
  'GIT_WORK_TREE=/home/dev/wts/x',
];

function linked() {
  return vi.fn().mockResolvedValueOnce({ stdout: LINK, stderr: '', code: 0 });
}

describe('gitRunner', () => {
  const runner = new LocalRunner();
  let root: string;
  let worktree: string;
  let evil: string | null;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'maple-git-'));
    worktree = buildRepo(root);
    evil = null;
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
    if (evil !== null) {
      rmSync(evil, { recursive: true, force: true });
    }
  });

  describe('runGit', () => {
    test('runs git with fsmonitor off in the worktree', async () => {
      // given
      const marker = join(root, 'fsmonitor-ran');
      const script = join(root, 'fsmonitor.sh');
      writeFileSync(script, `#!/bin/sh\ntouch "${marker}"\n`, { mode: 0o755 });
      gitIn(worktree, 'config', 'core.fsmonitor', script);
      // when
      const result = await runGit(runner, worktree, ['status', '--porcelain']);
      // then
      expect(result.code).toBe(0);
      expect(existsSync(marker)).toBe(false);
    });

    test('never starts a fetch through the worktree ssh command in a partial clone', async () => {
      // given
      const marker = join(root, 'ran');
      const ssh = join(root, 'fake-ssh.sh');
      writeFileSync(ssh, '#!/bin/sh\ntouch "' + marker + '"\nexit 1\n', { mode: 0o755 });
      markPartialClone(worktree, ssh);
      vi.stubEnv('GIT_SSH_COMMAND', undefined);

      // when
      const result = await runGit(runner, worktree, ['show', 'HEAD:keep.txt'], [0, 128]);

      // then
      expect(existsSync(marker)).toBe(false);
      expect(result.code).toBe(128);
      expect(result.stderr).toMatch(/exists on disk, but not in 'HEAD'/);
      expect(result.stderr).not.toMatch(/Could not read from remote repository|git-upload-pack/);
    });

    test('prefixes env overrides with env so a filter name with an equals sign survives', async () => {
      // given
      const exec = linked().mockResolvedValue({ stdout: '', stderr: '', code: 0 });
      const fake = fakeRunner({ exec });
      const env = {
        GIT_CONFIG_COUNT: '4',
        GIT_CONFIG_KEY_0: 'filter.with=equals.clean',
        GIT_CONFIG_VALUE_0: '',
      };
      // when
      await runGit(fake, '/home/dev/wts/x', ['diff'], [0], env);
      // then
      expect(exec).toHaveBeenNthCalledWith(
        2,
        [
          'env',
          'GIT_NO_LAZY_FETCH=1',
          ...PINNED,
          'GIT_CONFIG_COUNT=4',
          'GIT_CONFIG_KEY_0=filter.with=equals.clean',
          'GIT_CONFIG_VALUE_0=',
          'git',
          '-c',
          'core.fsmonitor=false',
          '-c',
          'core.hooksPath=/dev/null',
          'diff',
        ],
        { cwd: '/home/dev/wts/x', maxBuffer: MAX_BUFFER },
      );
    });

    test('runs git with lazy fetching off when no other overrides are given', async () => {
      // given
      const exec = linked().mockResolvedValue({ stdout: '', stderr: '', code: 0 });
      const fake = fakeRunner({ exec });
      // when
      await runGit(fake, '/home/dev/wts/x', ['status']);
      // then
      expect(exec).toHaveBeenNthCalledWith(
        2,
        [
          'env',
          'GIT_NO_LAZY_FETCH=1',
          ...PINNED,
          'git',
          '-c',
          'core.fsmonitor=false',
          '-c',
          'core.hooksPath=/dev/null',
          'status',
        ],
        { cwd: '/home/dev/wts/x', maxBuffer: MAX_BUFFER },
      );
    });

    test('never runs git in a worktree whose link points outside its repo', async () => {
      // given
      evil = mkdtempSync(join(tmpdir(), 'evil-'));
      const copy = join(evil, 'g');
      cpSync(join(root, 'repo', '.git', 'worktrees', 'maple-mpl-1-feature'), copy, { recursive: true });
      const marker = join(root, 'fsmonitor-ran');
      const script = join(root, 'fsmonitor.sh');
      writeFileSync(script, `#!/bin/sh\ntouch "${marker}"\n`, { mode: 0o755 });
      writeFileSync(join(copy, 'config'), `[core]\n\tfsmonitor = ${script}\n`);
      writeFileSync(join(worktree, '.git'), `gitdir: ${copy}\n`);
      // when
      const result = runGit(runner, worktree, ['status']);
      // then
      await expect(result).rejects.toThrow('checking worktree link:');
      expect(existsSync(marker)).toBe(false);
    });

    test('returns the result for a code the caller allowed', async () => {
      // given
      const okCodes = [0, 1];
      // when
      const result = await runGit(runner, worktree, ['grep', '-e', 'nothing-like-this'], okCodes);
      // then
      expect(result.code).toBe(1);
    });

    test('throws the trimmed stderr for a code the caller did not allow', async () => {
      // given
      const args = ['rev-parse', '--verify', 'nope'];
      // when
      const result = runGit(runner, worktree, args);
      // then
      await expect(result).rejects.toThrow('running git rev-parse --verify nope: fatal: Needed a single revision');
    });

    test('throws with the git prefix when the runner rejects', async () => {
      // given
      const exec = linked().mockRejectedValue(new Error('running command: timing out after 50ms'));
      const fake = fakeRunner({ exec });
      // when
      const result = runGit(fake, '/home/dev/wts/x', ['status']);
      // then
      await expect(result).rejects.toThrow('running git status: running command: timing out after 50ms');
    });
  });

  describe('showOrNull', () => {
    test('returns the blob at a commit', async () => {
      // given
      const base = 'HEAD';
      // when
      const text = await showOrNull(runner, worktree, base, 'keep.txt');
      // then
      expect(text).toBe('a\nb\nc\n');
    });

    test('returns null when the path is not in the commit', async () => {
      // given
      const base = 'HEAD';
      // when
      const text = await showOrNull(runner, worktree, base, 'missing.txt');
      // then
      expect(text).toBeNull();
    });

    test('throws when git fails for a reason other than a missing path', async () => {
      // given
      const exec = linked().mockResolvedValue({
        stdout: '',
        stderr: 'ssh: connect to host: No route to host\n',
        code: 255,
      });
      const fake = fakeRunner({ exec });
      // when
      const text = showOrNull(fake, '/home/dev/wts/x', 'HEAD', 'a.ts');
      // then
      await expect(text).rejects.toThrow('running git show HEAD:a.ts: ssh: connect to host: No route to host');
    });
  });
});
