import { describe, expect, test } from 'vitest';
import { splitVaultPath } from './splitVaultPath';

describe('splitVaultPath', () => {
  test.each<{ path: string; want: { vault: string; path: string } | null }>([
    { path: 'personal/Projects/a.md', want: { vault: 'personal', path: 'Projects/a.md' } },
    { path: 'infra/x.md', want: { vault: 'infra', path: 'x.md' } },
    { path: 'personal', want: null },
    { path: 'personal/', want: null },
    { path: '/a.md', want: null },
  ])('splits $path', ({ path, want }) => {
    // given
    // when
    const got = splitVaultPath(path);
    // then
    expect(got).toEqual(want);
  });
});
