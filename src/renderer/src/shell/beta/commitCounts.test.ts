import { describe, expect, test } from 'vitest';
import { commitCounts } from './commitCounts';

describe('commitCounts', () => {
  test.each([
    { maple: 3, dotclaude: 0, kind: '', want: '3 Maple commits' },
    { maple: 1, dotclaude: 2, kind: '', want: '1 Maple commit and 2 dotclaude commits' },
    { maple: 0, dotclaude: 1, kind: '', want: '1 dotclaude commit' },
    { maple: 2, dotclaude: 1, kind: 'new', want: '2 new Maple commits and 1 new dotclaude commit' },
  ])('names $want', ({ maple, dotclaude, kind, want }) => {
    // when
    const text = commitCounts({ maple, dotclaude }, kind);
    // then
    expect(text).toBe(want);
  });
});
