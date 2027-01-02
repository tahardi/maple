import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { shownConfig } from './shownConfig';

describe('shownConfig', () => {
  let dir = '';

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'maple-shown-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test.each([
    { name: 'the file as written', file: { maxWorking: 3 } },
    { name: 'the file value of an invalid config', file: { maxWorking: -1 } },
  ])('shows $name', async ({ file }) => {
    // given
    await writeFile(join(dir, 'config.json'), JSON.stringify(file));
    // when
    const result = await shownConfig(dir);
    // then
    expect(result).toEqual({ raw: file, error: null });
  });

  test('hands over base values the file overrides', async () => {
    // given
    const base = join(dir, 'base.json');
    await writeFile(base, JSON.stringify({ maxWorking: 3 }));
    await writeFile(join(dir, 'config.json'), JSON.stringify({ base, maxWorking: 5 }));
    // when
    const result = await shownConfig(dir);
    // then
    expect(result).toEqual({ raw: { base, maxWorking: 5 }, error: null, inherited: { maxWorking: 3 } });
  });

  test('shows the file when its base cannot be read', async () => {
    // given
    const raw = { base: join(dir, 'gone.json'), maxWorking: 3 };
    await writeFile(join(dir, 'config.json'), JSON.stringify(raw));
    // when
    const result = await shownConfig(dir);
    // then
    expect(result).toEqual({ raw, error: null });
  });

  test('passes a read error on', async () => {
    // given
    await writeFile(join(dir, 'config.json'), '[]');
    // when
    const result = await shownConfig(dir);
    // then
    expect(result).toEqual({ raw: null, error: 'reading config: expected an object' });
  });
});
