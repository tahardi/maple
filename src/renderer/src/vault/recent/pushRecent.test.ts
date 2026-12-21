import { describe, expect, test } from 'vitest';
import { pushRecent, RECENT_MAX } from './pushRecent';

describe('pushRecent', () => {
  test.each([
    { name: 'adds a note to the front', recent: ['a.md'], path: 'b.md', want: ['b.md', 'a.md'] },
    {
      name: 'moves a seen note to the front',
      recent: ['a.md', 'b.md', 'c.md'],
      path: 'c.md',
      want: ['c.md', 'a.md', 'b.md'],
    },
    { name: 'starts an empty list', recent: [], path: 'a.md', want: ['a.md'] },
  ])('$name', ({ recent, path, want }) => {
    // when
    const got = pushRecent(recent, path);

    // then
    expect(got).toEqual(want);
  });

  test('keeps only the newest notes', () => {
    // given
    const recent = Array.from({ length: RECENT_MAX }, (_, i) => `${String(i)}.md`);

    // when
    const got = pushRecent(recent, 'new.md');

    // then
    expect(got).toHaveLength(RECENT_MAX);
    expect(got[0]).toBe('new.md');
    expect(got).not.toContain(`${String(RECENT_MAX - 1)}.md`);
  });
});
