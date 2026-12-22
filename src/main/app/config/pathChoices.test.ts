import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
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

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  afterAll(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test.each([
    { name: 'everything visible in a folder', typed: '/', want: ['/model.bin', '/models/', '/notes.md'] },
    { name: 'entries starting with the typed name', typed: '/mod', want: ['/model.bin', '/models/'] },
    { name: 'hidden entries only when asked', typed: '/.', want: ['/.hidden'] },
    { name: 'nothing for a folder that does not exist', typed: '/missing/', want: [] },
  ])('lists $name', async ({ typed, want }) => {
    // given
    const text = `${dir}${typed}`;
    // when
    const choices = await pathChoices(text);
    // then
    expect(choices).toEqual(want.map((entry) => `${dir}${entry}`));
  });

  test.each(['src/', './', 'ffmpeg', ''])('lists nothing for "%s", which names no folder from / or ~', async (text) => {
    // when
    const choices = await pathChoices(text);
    // then
    expect(choices).toEqual([]);
  });

  test('ends a link to a folder in / and a broken link in nothing', async () => {
    // given
    const links = join(dir, 'models', 'links');
    await mkdir(links);
    await symlink(dir, join(links, 'folder'));
    await symlink(join(dir, 'gone'), join(links, 'broken'));
    // when
    const choices = await pathChoices(`${links}/`);
    // then
    expect(choices).toEqual([`${links}/broken`, `${links}/folder/`]);
  });

  test('offers the first 200 entries in order', async () => {
    // given
    const many = join(dir, 'models', 'many');
    await mkdir(many);
    const names = Array.from({ length: 205 }, (_, i) => `f${String(i).padStart(3, '0')}`);
    await Promise.all(names.toReversed().map((name) => writeFile(join(many, name), '')));
    // when
    const choices = await pathChoices(`${many}/`);
    // then
    expect(choices).toEqual(names.slice(0, 200).map((name) => `${many}/${name}`));
  });

  test('keeps a leading ~ as typed', async () => {
    // given
    vi.stubEnv('HOME', dir);
    // when
    const choices = await pathChoices('~/mod');
    // then
    expect(choices).toEqual(['~/model.bin', '~/models/']);
  });
});

describe('tildePath', () => {
  test.each([
    { path: join(homedir(), 'models/tiny.bin'), want: '~/models/tiny.bin' },
    { path: homedir(), want: '~' },
    { path: `${homedir()}-old/tiny.bin`, want: `${homedir()}-old/tiny.bin` },
    { path: '/usr/bin/ffmpeg', want: '/usr/bin/ffmpeg' },
  ])('writes $path as $want', ({ path, want }) => {
    // when
    const written = tildePath(path);
    // then
    expect(written).toBe(want);
  });
});
