import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test } from 'vitest';
import { aboutDetail, readBuildInfo } from './buildInfo';

const dirs: string[] = [];

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'maple-build-'));
  dirs.push(dir);
  return dir;
}

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe('readBuildInfo', () => {
  test('reads the commit and build date from build.json', async () => {
    // given
    const dir = await tempDir();
    await writeFile(join(dir, 'build.json'), '{"sha":"abc1234","date":"2026-11-11T10:00:00.000Z"}');
    // when
    const got = await readBuildInfo(dir);
    // then
    expect(got).toEqual({ sha: 'abc1234', date: '2026-11-11T10:00:00.000Z', channel: 'release' });
  });

  test.each([
    { file: 'a beta stamp', channel: '"beta"', want: 'beta' },
    { file: 'no channel', channel: null, want: 'release' },
    { file: 'an unknown channel', channel: '"nightly"', want: 'release' },
  ])('reads the channel as $want from $file', async ({ channel, want }) => {
    // given
    const dir = await tempDir();
    const field = channel === null ? '' : `,"channel":${channel}`;
    await writeFile(join(dir, 'build.json'), `{"sha":"abc1234","date":"2026-11-11T10:00:00.000Z"${field}}`);
    // when
    const got = await readBuildInfo(dir);
    // then
    expect(got.channel).toBe(want);
  });

  test('reads a missing build.json as release', async () => {
    // given
    const dir = await tempDir();
    // when
    const got = await readBuildInfo(dir);
    // then
    expect(got.channel).toBe('release');
  });

  test.each([
    { name: 'a missing file', content: null },
    { name: 'invalid JSON', content: '{not json' },
    { name: 'the wrong shape', content: '{"sha":1}' },
  ])('returns unknown when build.json is missing or unreadable: $name', async ({ content }) => {
    // given
    const dir = await tempDir();
    if (content !== null) {
      await writeFile(join(dir, 'build.json'), content);
    }
    // when
    const got = await readBuildInfo(dir);
    // then
    expect(got).toEqual({ sha: 'unknown', date: 'unknown', channel: 'release' });
  });
});

describe('aboutDetail', () => {
  test('names the version, commit, and build date', () => {
    // when
    const got = aboutDetail('0.1.0', { sha: 'abc1234', date: '2026-11-11T10:00:00.000Z', channel: 'beta' });
    // then
    expect(got).toBe('Version 0.1.0\nCommit abc1234\nBuilt 2026-11-11T10:00:00.000Z\nChannel beta');
  });
});
