import { describe, expect, test } from 'vitest';
import { renameBetaSessions } from './renameBetaSessions';
import type { SessionListFile } from './sessionListFile';

describe('renameBetaSessions', () => {
  test.each([
    { name: 'Beta: fix tabs', want: 'Vibe: fix tabs' },
    { name: 'Vibe: done', want: 'Vibe: done' },
    { name: 'Betamax', want: 'Betamax' },
  ])('renames $name to $want', ({ name, want }) => {
    // given
    const file: SessionListFile = {
      version: 1,
      current: 's1',
      sessions: [{ sessionId: 's1', name, startedAt: 1, tabId: null, closedAt: 2 }],
    };
    // when
    const renamed = renameBetaSessions(file);
    // then
    expect(renamed.version).toBe(1);
    expect(renamed.current).toBe('s1');
    expect(renamed.sessions.map((s) => s.name)).toEqual([want]);
  });
});
