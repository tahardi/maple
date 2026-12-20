import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, test } from 'vitest';
import { pathChoices, tildePath } from './pathChoices';

describe('pathChoices', () => {
  let dir = '';

  beforeAll(async () => {
    dir = await mkdtemp(join(tmpdir(), 'maple-paths-'));
    await mkdir(join(dir, 'models'));
    await writeFile(join(dir, 'model.bin'), '');
    await writeFile(join(dir, 'notes.md'), '');
    await writeFile(join(dir, '.hidden'), '');
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test.each([
    { name: 'everything visible in a folder', typed: '/', want: ['.hidden', 'model.bin', 'models/', 'notes.md'] },
    { name: 'entries starting with the typed name', typed: '/mod', want: ['model.bin', 'models/'] },
    { name: 'hidden entries only when asked', typed: '/.', want: ['.hidden'] },
    { name: 'nothing for a folder that does not exist', typed: '/missing/', want: [] },
  ])('lists $name', async ({ typed, want }) => {
    // given
    const text = `${dir}${typed}`;
    // when
    const choices = await pathChoices(text);
    // then
    const base = text.slice(0, text.lastIndexOf('/') + 1);
    expect(choices).toEqual(want.filter((w) => typed !== '/' || !w.startsWith('.')).map((w) => `${base}${w}`));
  });

  test('keeps a leading ~ as typed', async () => {
    // given
    const text = '~/';
    // when
    const choices = await pathChoices(text);
    // then
    expect(choices.every((c) => c.startsWith('~/'))).toBe(true);
  });
});

describe('tildePath', () => {
  test.each([
    { path: join(homedir(), 'models/tiny.bin'), want: '~/models/tiny.bin' },
    { path: '/usr/bin/ffmpeg', want: '/usr/bin/ffmpeg' },
  ])('writes $path as $want', ({ path, want }) => {
    // when
    const out = tildePath(path);
    // then
    expect(out).toBe(want);
  });
});
