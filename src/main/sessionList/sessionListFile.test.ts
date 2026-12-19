import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { EMPTY_LIST, loadSessionList, saveSessionList, type SessionListFile } from './sessionListFile';

describe('sessionListFile', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'maple-list-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test('loadSessionList of a missing file returns no sessions', async () => {
    // given
    // when
    const file = await loadSessionList('beta.json', dir);
    // then
    expect(file).toEqual(EMPTY_LIST);
  });

  test('saveSessionList then loadSessionList round-trips the sessions newest first', async () => {
    // given
    const file: SessionListFile = {
      version: 1,
      current: 's2',
      sessions: [
        { sessionId: 's1', name: 'old', startedAt: 1, tabId: null, closedAt: 5 },
        { sessionId: 's2', name: 'new', startedAt: 2, tabId: 't2', closedAt: null },
      ],
    };
    // when
    await saveSessionList('sessions.json', file, dir);
    const loaded = await loadSessionList('sessions.json', dir);
    // then
    expect(loaded).toEqual({ ...file, sessions: [file.sessions[1], file.sessions[0]] });
  });

  test('loadSessionList gives the old single tab id to the current session so its tmux reattaches', async () => {
    // given
    const old = {
      version: 1,
      tabId: 'shared-tab',
      current: 'b',
      sessions: [
        { sessionId: 'b', name: 'Beta: b', startedAt: 2 },
        { sessionId: 'a', name: 'Beta: a', startedAt: 1 },
      ],
    };
    await writeFile(join(dir, 'beta.json'), JSON.stringify(old));
    // when
    const loaded = await loadSessionList('beta.json', dir);
    // then
    expect(loaded.sessions).toEqual([
      { sessionId: 'b', name: 'Beta: b', startedAt: 2, tabId: 'shared-tab', closedAt: null },
      { sessionId: 'a', name: 'Beta: a', startedAt: 1, tabId: null, closedAt: null },
    ]);
  });

  test('loadSessionList of an invalid file throws reading sessions', async () => {
    // given
    await writeFile(join(dir, 'beta.json'), '{"version": 1, "sessions": "nope"}');
    // when
    const load = loadSessionList('beta.json', dir);
    // then
    await expect(load).rejects.toThrow(/^reading sessions: /);
  });
});
