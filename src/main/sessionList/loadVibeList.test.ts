import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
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

  test('returns no sessions when neither file exists', async () => {
    // given
    // when
    const list = await loadVibeList(dir);
    // then
    expect(list).toEqual(EMPTY_LIST);
  });
});
