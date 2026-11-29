import { describe, expect, test, vi } from 'vitest';
import { fakeRunner } from '@main/testing/fakeRunner';
import { insidePath } from './insidePath';

describe('insidePath', () => {
  test('resolves the worktree and the target in the VM', async () => {
    // given
    const exec = vi.fn().mockResolvedValue({ stdout: '/wt\n/wt/src/a.ts\n', stderr: '', code: 0 });
    const runner = fakeRunner({ exec });
    // when
    const got = await insidePath(runner, '/wt', 'src/a.ts');
    // then
    expect(got).toBe('/wt/src/a.ts');
    expect(exec).toHaveBeenCalledWith(['realpath', '-m', '--', '/wt', '/wt/src/a.ts']);
  });

  test.each([
    { name: 'a parent path', path: '../repo/a.ts', stdout: '/wt\n/repo/a.ts\n' },
    { name: 'an absolute path', path: '/etc/passwd', stdout: '/wt\n/etc/passwd\n' },
    { name: 'a symlink pointing out', path: 'leak', stdout: '/wt\n/home/dev/.config/xena/github-token\n' },
    { name: 'a path holding a newline', path: 'a\nb', stdout: '/wt\n/wt/a\nb\n' },
  ])('returns null for $name', async ({ path, stdout }) => {
    // given
    const exec = vi.fn().mockResolvedValue({ stdout, stderr: '', code: 0 });
    const runner = fakeRunner({ exec });
    // when
    const got = await insidePath(runner, '/wt', path);
    // then
    expect(got).toBeNull();
  });

  test('returns null when realpath fails', async () => {
    // given
    const exec = vi.fn().mockResolvedValue({ stdout: '', stderr: 'realpath: /wt: Permission denied', code: 1 });
    const runner = fakeRunner({ exec });
    // when
    const got = await insidePath(runner, '/wt', 'a.ts');
    // then
    expect(got).toBeNull();
  });
});
