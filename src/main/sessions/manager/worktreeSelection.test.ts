import { describe, expect, test } from 'vitest';
import type { TabState } from '@shared/types/tabs/tabState';
import { withSelectedWorktree, withWorktrees } from './worktreeSelection';

function tab(worktreePath: string | null, worktreePaths: string[]): TabState {
  return { id: 't1', projectKey: 'DIG', kind: 'card', cardKey: 'DIG-44', sessionId: 's1', worktreePath, worktreePaths };
}

describe('withWorktrees', () => {
  test.each([
    { name: 'the first worktree is found', selected: null, before: [], after: ['/a'], want: '/a' },
    { name: 'a newer worktree appears', selected: '/a', before: ['/a'], after: ['/b', '/a'], want: '/b' },
    {
      name: 'the list is unchanged after picking an older one',
      selected: '/a',
      before: ['/b', '/a'],
      after: ['/b', '/a'],
      want: '/a',
    },
    { name: 'the selected worktree is removed', selected: '/b', before: ['/b', '/a'], after: ['/a'], want: '/a' },
    { name: 'all are removed', selected: '/b', before: ['/b', '/a'], after: [], want: null },
  ])('withWorktrees selects $want when $name', ({ selected, before, after, want }) => {
    // given
    const current = tab(selected, before);
    // when
    const got = withWorktrees(current, after);
    // then
    expect(got).toEqual(tab(want, after));
  });

  test.each([
    { name: 'its own review checkout', paths: ['/wts/dig-days-dig-44-review'], want: true },
    { name: 'a review checkout among others', paths: ['/wts/dig-days-dig-44', '/wts/x-dig-44-review'], want: true },
    { name: 'a plain worktree', paths: ['/wts/dig-days-dig-44'], want: undefined },
    { name: 'a worktree only named like a review', paths: ['/wts/dig-days-dig-44-add-review'], want: undefined },
  ])('withWorktrees gives review $want to a card tab that finds $name', ({ paths, want }) => {
    // given
    const current = tab(null, []);
    // when
    const got = withWorktrees(current, paths);
    // then
    expect(got.review).toBe(want);
  });

  test('withWorktrees keeps a review tab a review when its checkout is gone', () => {
    // given
    const current = { ...tab('/wts/x-dig-44-review', ['/wts/x-dig-44-review']), review: true };
    // when
    const got = withWorktrees(current, []);
    // then
    expect(got.review).toBe(true);
  });
});

describe('withSelectedWorktree', () => {
  test('selects a listed worktree', () => {
    // given
    const current = tab('/b', ['/b', '/a']);
    // when
    const got = withSelectedWorktree(current, '/a');
    // then
    expect(got).toEqual(tab('/a', ['/b', '/a']));
  });

  test('throws for a path that is not listed', () => {
    // given
    const current = tab('/b', ['/b', '/a']);
    // when
    const select = () => withSelectedWorktree(current, '/x');
    // then
    expect(select).toThrow('selecting worktree: /x is not a worktree of DIG-44');
  });
});
