import { describe, expect, test, vi } from 'vitest';
import { fakeRunner } from '@main/testing/fakeRunner';
import { statPaths } from './statPaths';

describe('statPaths', () => {
  test('reads type, size, and mtime for every path in one find call', async () => {
    // given
    const stdout = 'f\x00120\x001762000000.5\x00./src/a.ts\x00l\x0011\x001762000001\x00./link\x00';
    const exec = vi.fn().mockResolvedValue({ stdout, stderr: '', code: 0 });
    const runner = fakeRunner({ exec });
    // when
    const got = await statPaths(runner, '/wt', ['src/a.ts', 'link']);
    // then
    expect(got).toEqual(
      new Map([
        ['src/a.ts', { type: 'f', size: 120, stamp: '120:1762000000.5' }],
        ['link', { type: 'l', size: 11, stamp: '11:1762000001' }],
      ]),
    );
    expect(exec).toHaveBeenCalledTimes(1);
    expect(exec).toHaveBeenCalledWith(
      ['find', './src/a.ts', './link', '-maxdepth', '0', '-printf', '%y\\0%s\\0%T@\\0%p\\0'],
      {
        cwd: '/wt',
      },
    );
  });

  test('passes an absolute path unchanged and keys it by the same path', async () => {
    // given
    const exec = vi.fn().mockResolvedValue({ stdout: 'f\x003\x00100\x00/wt/src/a.ts\x00', stderr: '', code: 0 });
    const runner = fakeRunner({ exec });
    // when
    const got = await statPaths(runner, '/wt', ['/wt/src/a.ts']);
    // then
    expect(got).toEqual(new Map([['/wt/src/a.ts', { type: 'f', size: 3, stamp: '3:100' }]]));
    expect(exec).toHaveBeenCalledWith(['find', '/wt/src/a.ts', '-maxdepth', '0', '-printf', '%y\\0%s\\0%T@\\0%p\\0'], {
      cwd: '/wt',
    });
  });

  test('leaves out a path that is gone', async () => {
    // given
    const exec = vi.fn().mockResolvedValue({
      stdout: 'f\x003\x00100\x00./a.ts\x00',
      stderr: "find: './gone.ts': No such file or directory\n",
      code: 1,
    });
    const runner = fakeRunner({ exec });
    // when
    const got = await statPaths(runner, '/wt', ['a.ts', 'gone.ts']);
    // then
    expect(got).toEqual(new Map([['a.ts', { type: 'f', size: 3, stamp: '3:100' }]]));
  });

  test('returns an empty map and runs nothing for no paths', async () => {
    // given
    const exec = vi.fn();
    const runner = fakeRunner({ exec });
    // when
    const got = await statPaths(runner, '/wt', []);
    // then
    expect(got).toEqual(new Map());
    expect(exec).not.toHaveBeenCalled();
  });

  test.each([
    { name: 'any other code', code: 2, stderr: 'find: permission denied\n' },
    { name: 'a code 1 failure other than a missing path', code: 1, stderr: "find: './a/b': Not a directory\n" },
    {
      name: 'a code 1 mixing a missing path with another failure',
      code: 1,
      stderr: "find: './gone': No such file or directory\nfind: './a/b': Permission denied\n",
    },
  ])('throws the trimmed stderr for $name', async ({ code, stderr }) => {
    // given
    const exec = vi.fn().mockResolvedValue({ stdout: '', stderr, code });
    const runner = fakeRunner({ exec });
    // when
    const got = statPaths(runner, '/wt', ['a/b']);
    // then
    await expect(got).rejects.toThrow(`stating files: ${stderr.trim()}`);
  });
});
