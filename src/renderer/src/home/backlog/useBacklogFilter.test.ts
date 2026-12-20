import { act, renderHook } from '@testing-library/react';
import { useBacklogFilter } from './useBacklogFilter';

describe('useBacklogFilter', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  test('starts on every epic and To Do only', () => {
    // given
    // when
    const { result } = renderHook(() => useBacklogFilter('DIG'));
    // then
    expect(result.current.epic).toBeNull();
    expect([...result.current.statuses]).toEqual(['To Do']);
  });

  test('picking an epic saves it for that project only', () => {
    // given
    const { result } = renderHook(() => useBacklogFilter('DIG'));
    // when
    act(() => {
      result.current.pickEpic('DIG-2');
    });
    // then
    expect(result.current.epic).toBe('DIG-2');
    expect(renderHook(() => useBacklogFilter('DIG')).result.current.epic).toBe('DIG-2');
    expect(renderHook(() => useBacklogFilter('BEAR')).result.current.epic).toBeNull();
  });

  test('picking every epic again forgets the saved one', () => {
    // given
    const { result } = renderHook(() => useBacklogFilter('DIG'));
    act(() => {
      result.current.pickEpic('DIG-2');
    });
    // when
    act(() => {
      result.current.pickEpic(null);
    });
    // then
    expect(renderHook(() => useBacklogFilter('DIG')).result.current.epic).toBeNull();
  });

  test('toggling statuses saves them for that project only', () => {
    // given
    const { result } = renderHook(() => useBacklogFilter('DIG'));
    // when
    act(() => {
      result.current.toggleStatus('Done');
    });
    act(() => {
      result.current.toggleStatus('To Do');
    });
    // then
    expect([...result.current.statuses]).toEqual(['Done']);
    expect([...renderHook(() => useBacklogFilter('DIG')).result.current.statuses]).toEqual(['Done']);
    expect([...renderHook(() => useBacklogFilter('BEAR')).result.current.statuses]).toEqual(['To Do']);
  });

  test.each([
    { name: 'not JSON', saved: '{' },
    { name: 'not a list', saved: '"Done"' },
  ])('a saved status list that is $name falls back to To Do', ({ saved }) => {
    // given
    localStorage.setItem('maple.backlogStatuses.DIG', saved);
    // when
    const { result } = renderHook(() => useBacklogFilter('DIG'));
    // then
    expect([...result.current.statuses]).toEqual(['To Do']);
  });

  test('drops unknown saved statuses', () => {
    // given
    localStorage.setItem('maple.backlogStatuses.DIG', '["Done","Blocked"]');
    // when
    const { result } = renderHook(() => useBacklogFilter('DIG'));
    // then
    expect([...result.current.statuses]).toEqual(['Done']);
  });

  test('a storage error keeps the defaults', () => {
    // given
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
      removeItem: () => {
        throw new Error('denied');
      },
    });
    // when
    const { result } = renderHook(() => useBacklogFilter('DIG'));
    // then
    expect(result.current.epic).toBeNull();
    expect(() => {
      act(() => {
        result.current.pickEpic('DIG-2');
        result.current.toggleStatus('Done');
      });
    }).not.toThrow();
  });
});
