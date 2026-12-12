import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { worktreeClaudePaths } from './worktreeClaudePaths';

describe('worktreeClaudePaths', () => {
  let dir = '';

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'worktree-claude-paths-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test('lists the Claude folder and server file of the worktrees dir and each worktree', async () => {
    // given
    await mkdir(join(dir, 'b'));
    await mkdir(join(dir, 'a'));

    // when
    const paths = worktreeClaudePaths(dir);

    // then
    expect(paths).toEqual([
      join(dir, '.claude'),
      join(dir, '.mcp.json'),
      join(dir, 'a', '.claude'),
      join(dir, 'a', '.mcp.json'),
      join(dir, 'b', '.claude'),
      join(dir, 'b', '.mcp.json'),
    ]);
  });

  test('skips plain files in the worktrees dir', async () => {
    // given
    await writeFile(join(dir, 'notes.txt'), 'x');

    // when
    const paths = worktreeClaudePaths(dir);

    // then
    expect(paths).toEqual([join(dir, '.claude'), join(dir, '.mcp.json')]);
  });

  test('returns only the worktrees dir paths when the dir does not exist', () => {
    // given
    const missing = join(dir, 'missing');

    // when
    const paths = worktreeClaudePaths(missing);

    // then
    expect(paths).toEqual([join(missing, '.claude'), join(missing, '.mcp.json')]);
  });

  test('throws when the worktrees dir cannot be read', async () => {
    // given
    const file = join(dir, 'file');
    await writeFile(file, 'x');

    // when
    const read = () => worktreeClaudePaths(file);

    // then
    expect(read).toThrow(/^reading worktrees dir: /);
  });
});
