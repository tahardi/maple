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
    { name: 'the file as written', file: { notifications: true }, choice: null, want: { notifications: true } },
    { name: 'no notifications key when none is set', file: { maxWorking: 3 }, choice: null, want: { maxWorking: 3 } },
    { name: 'no key when the choice is the default', file: { maxWorking: 3 }, choice: true, want: { maxWorking: 3 } },
    {
      name: 'the file value of an invalid config',
      file: { notifications: false, maxWorking: -1 },
      choice: null,
      want: { notifications: false, maxWorking: -1 },
    },
    { name: 'the menu choice', file: { notifications: true }, choice: false, want: { notifications: false } },
  ])('shows $name', async ({ file, choice, want }) => {
    // given
    await writeFile(join(dir, 'config.json'), JSON.stringify(file));
    // when
    const result = await shownConfig(choice, dir);
    // then
    expect(result).toEqual({ raw: want, error: null });
  });

  test('shows notifications off when only the base turns them off', async () => {
    // given
    const base = join(dir, 'base.json');
    await writeFile(base, JSON.stringify({ notifications: false, maxWorking: 3 }));
    await writeFile(join(dir, 'config.json'), JSON.stringify({ base }));
    // when
    const result = await shownConfig(null, dir);
    // then
    expect(result).toEqual({
      raw: { base, notifications: false },
      error: null,
      inherited: { maxWorking: 3, notifications: false },
    });
  });

  test('hands over base values the file overrides', async () => {
    // given
    const base = join(dir, 'base.json');
    await writeFile(base, JSON.stringify({ maxWorking: 3 }));
    await writeFile(join(dir, 'config.json'), JSON.stringify({ base, maxWorking: 5 }));
    // when
    const result = await shownConfig(null, dir);
    // then
    expect(result).toEqual({ raw: { base, maxWorking: 5 }, error: null, inherited: { maxWorking: 3 } });
  });

  test('shows the file when its base cannot be read', async () => {
    // given
    const raw = { base: join(dir, 'gone.json'), maxWorking: 3 };
    await writeFile(join(dir, 'config.json'), JSON.stringify(raw));
    // when
    const result = await shownConfig(null, dir);
    // then
    expect(result).toEqual({ raw, error: null });
  });

  test('passes a read error on', async () => {
    // given
    await writeFile(join(dir, 'config.json'), '[]');
    // when
    const result = await shownConfig(false, dir);
    // then
    expect(result).toEqual({ raw: null, error: 'reading config: expected an object' });
  });
});
