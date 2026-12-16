import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { LocalRunner } from '@main/remote/localRunner';
import { readReviewDrafts } from './readReviewDrafts';

function draft(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'c1',
    path: 'src/a.ts',
    line: 3,
    body: 'Check the length first.',
    kind: 'review',
    severity: null,
    ...overrides,
  };
}

function file(comments: Record<string, unknown>[], overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { version: 1, card: 'MPL-1', headSha: 'a'.repeat(40), summary: 'Looks close.', comments, ...overrides };
}

describe('readReviewDrafts', () => {
  let dir = '';
  const runner = new LocalRunner();

  const save = (content: unknown): Promise<void> =>
    writeFile(join(dir, 'reviews', 'MPL-1.json'), JSON.stringify(content));

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'maple-reviews-'));
    await mkdir(join(dir, 'reviews'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test('returns null when the file is missing', async () => {
    // given
    // when
    const got = await readReviewDrafts(runner, dir, 'MPL-1');
    // then
    expect(got).toBeNull();
  });

  test('reads a valid drafts file', async () => {
    // given
    const content = file([draft(), draft({ id: 'c2', path: 'src/b.ts', kind: 'security', severity: 'high' })]);
    await save(content);
    // when
    const got = await readReviewDrafts(runner, dir, 'MPL-1');
    // then
    expect(got).toEqual(content);
  });

  test.each([
    { name: '51 comments', content: file(Array.from({ length: 51 }, (_, i) => draft({ id: `c${String(i)}` }))) },
    { name: 'a 4001-character body', content: file([draft({ body: 'x'.repeat(4001) })]) },
    { name: 'a 4001-character summary', content: file([], { summary: 'x'.repeat(4001) }) },
    { name: 'the path ../x', content: file([draft({ path: '../x' })]) },
    { name: 'the path /etc/passwd', content: file([draft({ path: '/etc/passwd' })]) },
    { name: 'line 0', content: file([draft({ line: 0 })]) },
    { name: 'the kind style', content: file([draft({ kind: 'style' })]) },
    { name: 'a security draft with null severity', content: file([draft({ kind: 'security' })]) },
    { name: 'a review draft with severity low', content: file([draft({ severity: 'low' })]) },
    { name: 'two comments with id c1', content: file([draft(), draft({ line: 4 })]) },
    { name: 'the headSha abc', content: file([], { headSha: 'abc' }) },
  ])('rejects $name', async ({ content }) => {
    // given
    await save(content);
    // when
    const read = readReviewDrafts(runner, dir, 'MPL-1');
    // then
    await expect(read).rejects.toThrow(/^reading review drafts: MPL-1\.json: /);
  });

  test('rejects text that is not JSON without echoing it', async () => {
    // given
    await writeFile(join(dir, 'reviews', 'MPL-1.json'), 'JIRA_TOKEN=secret-value');
    // when
    const read = readReviewDrafts(runner, dir, 'MPL-1');
    // then
    await expect(read).rejects.toThrow(/^reading review drafts: MPL-1\.json: not valid JSON$/);
  });

  test('rejects a symlink', async () => {
    // given
    await writeFile(join(dir, 'other.json'), JSON.stringify(file([])));
    await symlink(join(dir, 'other.json'), join(dir, 'reviews', 'MPL-1.json'));
    // when
    const read = readReviewDrafts(runner, dir, 'MPL-1');
    // then
    await expect(read).rejects.toThrow('reading review drafts: MPL-1.json is not a regular file');
  });

  test('rejects a file for another card', async () => {
    // given
    await save(file([], { card: 'MPL-2' }));
    // when
    const read = readReviewDrafts(runner, dir, 'MPL-1');
    // then
    await expect(read).rejects.toThrow('reading review drafts: MPL-1.json is for MPL-2');
  });

  test('rejects a file from a newer Maple', async () => {
    // given
    await save(file([], { version: 2 }));
    // when
    const read = readReviewDrafts(runner, dir, 'MPL-1');
    // then
    await expect(read).rejects.toThrow('reading review drafts: MPL-1.json is from a newer Maple');
  });

  test('rejects a bad card key', async () => {
    // given
    // when
    const read = readReviewDrafts(runner, dir, '../x');
    // then
    await expect(read).rejects.toThrow('reading review drafts: bad card key ../x');
  });
});
