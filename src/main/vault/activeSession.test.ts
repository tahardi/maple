import { mkdir, mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { setActiveSession } from './activeSession';

describe('activeSession', () => {
  let dir = '';

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'maple-active-session-'));
    vi.stubEnv('MAPLE_CONFIG_DIR', dir);
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  });

  test('setActiveSession writes the id and one newline', async () => {
    // given
    const sessionId = '11111111-2222-3333-4444-555555555555';

    // when
    await setActiveSession(sessionId);

    // then
    expect(await readFile(join(dir, 'snapshots', 'session'), 'utf8')).toBe(`${sessionId}\n`);
  });

  test('setActiveSession replaces the id already on disk', async () => {
    // given
    await mkdir(join(dir, 'snapshots'), { recursive: true });
    await writeFile(join(dir, 'snapshots', 'session'), 'old-1\n');

    // when
    await setActiveSession('new-1');

    // then
    expect(await readFile(join(dir, 'snapshots', 'session'), 'utf8')).toBe('new-1\n');
  });

  test('setActiveSession creates the snapshots folder when it is missing', async () => {
    // given
    const sessionId = 's1';

    // when
    await setActiveSession(sessionId);

    // then
    expect((await stat(join(dir, 'snapshots'))).mode & 0o777).toBe(0o700);
  });

  test('setActiveSession writes the file so only Taylor can read it', async () => {
    // given
    const sessionId = 's1';

    // when
    await setActiveSession(sessionId);

    // then
    expect((await stat(join(dir, 'snapshots', 'session'))).mode & 0o777).toBe(0o600);
  });

  test('setActiveSession leaves no temp file behind', async () => {
    // given
    const sessionId = 's1';

    // when
    await setActiveSession(sessionId);

    // then
    expect(await readdir(join(dir, 'snapshots'))).toEqual(['session']);
  });

  test('setActiveSession with no session removes the file', async () => {
    // given
    await mkdir(join(dir, 'snapshots'), { recursive: true });
    await writeFile(join(dir, 'snapshots', 'session'), 'old-1\n');

    // when
    await setActiveSession(null);

    // then
    expect(await readdir(join(dir, 'snapshots'))).toEqual([]);
  });

  test('setActiveSession with no session does nothing when there is no file', async () => {
    // given
    const sessionId = null;

    // when
    const got = setActiveSession(sessionId);

    // then
    await expect(got).resolves.toBeUndefined();
    await expect(readdir(join(dir, 'snapshots'))).rejects.toThrow('ENOENT');
  });

  test('setActiveSession reports a folder it cannot create', async () => {
    // given
    await writeFile(join(dir, 'blocked'), '');
    vi.stubEnv('MAPLE_CONFIG_DIR', join(dir, 'blocked'));

    // when
    const got = setActiveSession('s1');

    // then
    await expect(got).rejects.toThrow(/^writing active session: /);
  });

  test.each(['a/b', '..', '', 'id with space', 'a'.repeat(65), 'sess\u0000ion'])(
    'setActiveSession refuses the id %s',
    async (sessionId) => {
      // given
      await mkdir(join(dir, 'snapshots'), { recursive: true });

      // when
      const got = setActiveSession(sessionId);

      // then
      await expect(got).rejects.toThrow('writing active session: bad session id');
      expect(await readdir(join(dir, 'snapshots'))).toEqual([]);
    },
  );
});
