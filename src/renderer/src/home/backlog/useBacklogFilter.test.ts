import { act, renderHook } from '@testing-library/react';
import { card } from '@renderer/testing/sprintFixture';
import { useBacklogFilter } from './useBacklogFilter';

const SEARCH = { key: 'HALO-2', summary: 'Search', color: 'purple' };
const CARDS = [card('HALO-5', 'To Do'), card('HALO-6', 'To Do', { epic: SEARCH })];

describe('useBacklogFilter', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  test('starts on every epic and To Do only', () => {
    // given
    // when
    const { result } = renderHook(() => useBacklogFilter('HALO', CARDS));
    // then
    expect(result.current.epic).toBeNull();
    expect([...result.current.statuses]).toEqual(['To Do']);
  });

  test('picking an epic saves it for that project only', () => {
    // given
    const { result } = renderHook(() => useBacklogFilter('HALO', CARDS));
    // when
    act(() => {
      result.current.pickEpic('HALO-2');
    });
    // then
    expect(localStorage.getItem('maple.backlogEpic.HALO')).toBe('HALO-2');
    expect(renderHook(() => useBacklogFilter('HALO', CARDS)).result.current.epic).toBe('HALO-2');
    expect(renderHook(() => useBacklogFilter('DIG', CARDS)).result.current.epic).toBeNull();
  });

  test('picking every epic again forgets the saved one', () => {
    // given
    const { result } = renderHook(() => useBacklogFilter('HALO', CARDS));
    act(() => {
      result.current.pickEpic('HALO-2');
    });
    // when
    act(() => {
      result.current.pickEpic(null);
    });
    // then
    expect(localStorage.getItem('maple.backlogEpic.HALO')).toBeNull();
  });

  test('a saved epic with no cards shows every card', () => {
    // given
    localStorage.setItem('maple.backlogEpic.HALO', 'HALO-99');
    // when
    const { result } = renderHook(() => useBacklogFilter('HALO', CARDS));
    // then
    expect(result.current.epic).toBeNull();
    expect(CARDS.filter(result.current.isShown).map((c) => c.key)).toEqual(['HALO-5', 'HALO-6']);
  });

  test('toggling statuses saves them for that project only', () => {
    // given
    const { result } = renderHook(() => useBacklogFilter('HALO', CARDS));
    // when
    act(() => {
      result.current.toggleStatus('Done');
    });
    act(() => {
      result.current.toggleStatus('In Progress');
    });
    // then
    expect(localStorage.getItem('maple.backlogStatuses.HALO')).toBe('["To Do","In Progress","Done"]');
    expect([...renderHook(() => useBacklogFilter('DIG', CARDS)).result.current.statuses]).toEqual(['To Do']);
  });

  test.each([
    { name: 'not JSON', saved: '{' },
    { name: 'not a list', saved: '"Done"' },
  ])('a saved status list that is $name falls back to To Do', ({ saved }) => {
    // given
    localStorage.setItem('maple.backlogStatuses.HALO', saved);
    // when
    const { result } = renderHook(() => useBacklogFilter('HALO', CARDS));
    // then
    expect([...result.current.statuses]).toEqual(['To Do']);
  });

  test('drops unknown saved statuses', () => {
    // given
    localStorage.setItem('maple.backlogStatuses.HALO', '["Done","Blocked",3]');
    // when
    const { result } = renderHook(() => useBacklogFilter('HALO', CARDS));
    // then
    expect([...result.current.statuses]).toEqual(['Done']);
  });

  test('a storage error keeps the defaults', () => {
    // given
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('denied');
    });
    // when
    const { result } = renderHook(() => useBacklogFilter('HALO', CARDS));
    // then
    expect(result.current.epic).toBeNull();
    expect([...result.current.statuses]).toEqual(['To Do']);
    // when
    act(() => {
      result.current.pickEpic('HALO-2');
    });
    act(() => {
      result.current.toggleStatus('Done');
    });
    act(() => {
      result.current.pickEpic(null);
    });
    // then
    expect(result.current.epic).toBeNull();
    expect([...result.current.statuses]).toEqual(['To Do', 'Done']);
  });
});
