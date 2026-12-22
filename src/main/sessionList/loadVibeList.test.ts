import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { appLogger } from '@main/app/log/log';
import { loadVibeList } from './loadVibeList';
import { EMPTY_LIST, saveSessionList, type SessionListFile } from './sessionListFile';

function listOf(...names: readonly string[]): SessionListFile {
  return {
    version: 1,
    current: 's0',
    sessions: names.map((name, i) => ({
      sessionId: `s${String(i)}`,
      name,
      startedAt: 10 - i,
      tabId: null,
      closedAt: null,
    })),
  };
}

describe('loadVibeList', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'maple-vibe-list-'));
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(dir, { recursive: true, force: true });
  });

  test('reads vibe.json when it exists', async () => {
    // given
    await saveSessionList('vibe.json', listOf('Vibe: fix tabs'), dir);
    // when
    const list = await loadVibeList(dir);
    // then
    expect(list).toEqual(listOf('Vibe: fix tabs'));
  });

  test('reads beta.json and renames its Beta: sessions to Vibe: when vibe.json is missing', async () => {
    // given
    await saveSessionList('beta.json', listOf('Beta: fix tabs', 'Vibe: done', 'Betamax'), dir);
    // when
    const list = await loadVibeList(dir);
    // then
    expect(list).toEqual(listOf('Vibe: fix tabs', 'Vibe: done', 'Betamax'));
  });

  test('prefers vibe.json over beta.json', async () => {
    // given
    await saveSessionList('vibe.json', listOf('Vibe: new'), dir);
    await saveSessionList('beta.json', listOf('Beta: old'), dir);
    // when
    const list = await loadVibeList(dir);
    // then
    expect(list).toEqual(listOf('Vibe: new'));
  });

  test('keeps an empty vibe.json over beta.json', async () => {
    // given
    await saveSessionList('vibe.json', { version: 1, current: null, sessions: [] }, dir);
    await saveSessionList('beta.json', listOf('Beta: old'), dir);
    // when
    const list = await loadVibeList(dir);
    // then
    expect(list.sessions).toEqual([]);
  });

  test('throws on an unreadable vibe.json without reading beta.json', async () => {
    // given
    await writeFile(join(dir, 'vibe.json'), '{not json');
    await saveSessionList('beta.json', listOf('Beta: old'), dir);
    // when
    const loading = loadVibeList(dir);
    // then
    await expect(loading).rejects.toThrow(/^reading sessions: /);
  });

  test('logs when it reads the sessions from beta.json', async () => {
    // given
    const info = vi.spyOn(appLogger, 'info').mockImplementation(() => undefined);
    await saveSessionList('beta.json', listOf('Beta: a', 'Beta: b'), dir);
    // when
    await loadVibeList(dir);
    // then
    expect(info).toHaveBeenCalledWith('session', 'reading the vibe list from beta.json', { sessions: 2 });
  });

  test('returns no sessions and logs nothing when neither file exists', async () => {
    // given
    const info = vi.spyOn(appLogger, 'info').mockImplementation(() => undefined);
    // when
    const list = await loadVibeList(dir);
    // then
    expect(list).toEqual(EMPTY_LIST);
    expect(info).not.toHaveBeenCalled();
  });
});
