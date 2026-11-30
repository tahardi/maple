import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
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
});
