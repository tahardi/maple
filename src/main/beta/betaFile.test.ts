import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { loadBeta, saveBeta, type BetaFile } from './betaFile';

describe('betaFile', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'maple-beta-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test('loadBeta of a missing file returns no tab and no sessions', async () => {
    // given
    const empty: BetaFile = { version: 1, tabId: null, current: null, sessions: [] };
    // when
    const file = await loadBeta(dir);
    // then
    expect(file).toEqual(empty);
  });

  test('saveBeta then loadBeta round-trips the tab id, current session, and sessions', async () => {
    // given
    const file: BetaFile = {
      version: 1,
      tabId: 'tab-1',
      current: 's2',
      sessions: [
        { sessionId: 's1', name: 'Beta: old', startedAt: 1 },
        { sessionId: 's2', name: 'Beta: new', startedAt: 2 },
      ],
    };
    // when
    await saveBeta(file, dir);
    const loaded = await loadBeta(dir);
    // then
    expect(loaded).toEqual({ ...file, sessions: [file.sessions[1], file.sessions[0]] });
  });

  test('loadBeta of an invalid file throws reading beta sessions', async () => {
    // given
    await writeFile(join(dir, 'beta.json'), '{"version": 1, "sessions": "nope"}');
    // when
    const load = loadBeta(dir);
    // then
    await expect(load).rejects.toThrow(/^reading beta sessions: /);
  });
});
