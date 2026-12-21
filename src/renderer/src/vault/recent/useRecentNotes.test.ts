import { act, renderHook } from '@testing-library/react';
import { useRecentNotes } from './useRecentNotes';

const KEY = 'maple.vault.recent';

describe('useRecentNotes', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  test.each([
    { name: 'loads saved notes', saved: '["a.md","b.md"]', want: ['a.md', 'b.md'] },
    { name: 'drops saved values that are not strings', saved: '["a.md",3,null]', want: ['a.md'] },
    { name: 'starts empty when the saved value is not a list', saved: '{"a":1}', want: [] },
    { name: 'starts empty when the saved value is not JSON', saved: 'nope', want: [] },
  ])('$name', ({ saved, want }) => {
    // given
    localStorage.setItem(KEY, saved);

    // when
    const { result } = renderHook(() => useRecentNotes());

    // then
    expect(result.current.recent).toEqual(want);
  });

  test('saves an added note', () => {
    // given
    const { result } = renderHook(() => useRecentNotes());

    // when
    act(() => {
      result.current.add('a.md');
    });

    // then
    expect(result.current.recent).toEqual(['a.md']);
    expect(localStorage.getItem(KEY)).toBe('["a.md"]');
  });

  test.each([
    { name: 'follows a renamed note', from: 'p/a.md', to: 'p/c.md', want: ['p/c.md', 'p/x/b.md'] },
    { name: 'follows notes in a moved folder', from: 'p/x', to: 'p/y', want: ['p/a.md', 'p/y/b.md'] },
    {
      name: 'lists a note once when it takes the name of a listed one',
      from: 'p/x/b.md',
      to: 'p/a.md',
      want: ['p/a.md'],
    },
  ])('$name', ({ from, to, want }) => {
    // given
    localStorage.setItem(KEY, '["p/a.md","p/x/b.md"]');
    const { result } = renderHook(() => useRecentNotes());

    // when
    act(() => {
      result.current.move(from, to);
    });

    // then
    expect(result.current.recent).toEqual(want);
  });

  test('still lists an added note when saving fails', () => {
    // given
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('storage is full');
    });
    const { result } = renderHook(() => useRecentNotes());

    // when
    act(() => {
      result.current.add('a.md');
    });

    // then
    expect(setItem).toHaveBeenCalled();
    expect(result.current.recent).toEqual(['a.md']);
    setItem.mockRestore();
  });
});
