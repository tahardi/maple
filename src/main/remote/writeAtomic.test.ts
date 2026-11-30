import { lstat, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { fakeRunner } from '@main/testing/fakeRunner';
import { LocalRunner } from './localRunner';
import { writeAtomic } from './writeAtomic';

describe('writeAtomic', () => {
  let dir = '';
  const runner = new LocalRunner();

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'maple-write-atomic-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test('writes a file that was not there', async () => {
    // given
    const path = join(dir, 'MPL-1.json');
    // when
    await writeAtomic(runner, path, '{"new":true}');
    // then
    expect(await readFile(path, 'utf8')).toBe('{"new":true}');
  });

  test('replaces an existing file', async () => {
    // given
    const path = join(dir, 'MPL-1.json');
    await writeFile(path, '{"old":true}');
    // when
    await writeAtomic(runner, path, '{"new":true}');
    // then
    expect(await readFile(path, 'utf8')).toBe('{"new":true}');
  });

  test('leaves no temp file behind', async () => {
    // given
    const path = join(dir, 'MPL-1.json');
    // when
    await writeAtomic(runner, path, '{}');
    // then
    expect(await readdir(dir)).toEqual(['MPL-1.json']);
  });

  test('leaves the old file alone when the write fails', async () => {
    // given
    const path = join(dir, 'MPL-1.json');
    await writeFile(path, 'keep');
    // when
    const run = writeAtomic(runner, join(dir, 'missing', 'MPL-1.json'), '{}');
    // then
    await expect(run).rejects.toThrow(/^writing /);
    expect(await readFile(path, 'utf8')).toBe('keep');
    expect(await readdir(dir)).toEqual(['MPL-1.json']);
  });

  test('sends the text on stdin', async () => {
    // given
    const exec = vi.fn().mockResolvedValue({ stdout: '', stderr: '', code: 0 });
    // when
    await writeAtomic(fakeRunner({ exec }), '/vm/MPL-1.json', '{"a":1}');
    // then
    expect(exec).toHaveBeenCalledTimes(1);
    const opts: unknown = exec.mock.calls[0][1];
    expect(opts).toEqual({ input: '{"a":1}' });
  });

  test('replaces a symlink at the path instead of writing through it', async () => {
    // given
    const outside = await mkdtemp(join(tmpdir(), 'maple-write-outside-'));
    await writeFile(join(outside, 'target'), 'keep');
    const path = join(dir, 'MPL-1.json');
    await symlink(join(outside, 'target'), path);
    // when
    await writeAtomic(runner, path, '{}');
    // then
    const target = await readFile(join(outside, 'target'), 'utf8');
    const replaced = (await lstat(path)).isFile();
    await rm(outside, { recursive: true, force: true });
    expect(target).toBe('keep');
    expect(replaced).toBe(true);
  });

  test.each(['with space.json', "quote'd.json", '$(touch pwned).json', '-leading.json'])(
    'writes the path %s literally',
    async (name) => {
      // given
      const path = join(dir, name);
      // when
      await writeAtomic(runner, path, '{}');
      // then
      expect(await readdir(dir)).toEqual([name]);
    },
  );

  test('never names the temp file after the process id', async () => {
    // given
    const exec = vi.fn().mockResolvedValue({ stdout: '', stderr: '', code: 0 });
    // when
    await writeAtomic(fakeRunner({ exec }), '/vm/MPL-1.json', '{}');
    // then
    const cmd = exec.mock.calls[0][0] as string[];
    expect(cmd.slice(0, 2)).toEqual(['sh', '-c']);
    expect(cmd.slice(3)).toEqual(['sh', '/vm/MPL-1.json']);
    expect(cmd[2]).toContain('mktemp');
    expect(cmd[2]).not.toContain('$$');
  });
});
