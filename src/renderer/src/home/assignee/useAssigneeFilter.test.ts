import type { Assignee } from '@shared/types/jira/assignee';
import { act, renderHook, waitFor } from '@testing-library/react';
import { fakeMaple } from '../../testing/fakeMaple';
import { card } from '../../testing/sprintFixture';
import { useAssigneeFilter } from './useAssigneeFilter';

const avery: Assignee = { accountId: 'a1', name: 'Avery' };
const blake: Assignee = { accountId: 'b2', name: 'Blake' };
const casey: Assignee = { accountId: 'c3', name: 'Casey' };

const cards = [
  card('DIG-1', 'To Do', { assignee: blake }),
  card('DIG-2', 'To Do', { assignee: avery }),
  card('DIG-3', 'In Progress'),
  card('DIG-4', 'Done', { assignee: casey }),
];

function withPeople(people: readonly Assignee[]) {
  fakeMaple({ jira: { people: () => Promise.resolve({ data: [...people], error: null, fetchedAt: null }) } });
}

describe('useAssigneeFilter', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  test('starts at everyone and shows every card', () => {
    // given
    withPeople([avery, blake]);
    // when
    const { result } = renderHook(() => useAssigneeFilter('DIG', cards));
    // then
    expect(result.current.pick).toBe('everyone');
    expect(result.current.shown).toEqual(cards);
  });

  test('lists project people then card assignees not in the list, sorted by name, without repeats', async () => {
    // given
    withPeople([blake, avery]);
    // when
    const { result } = renderHook(() => useAssigneeFilter('DIG', cards));
    // then
    await waitFor(() => {
      expect(result.current.options).toEqual([avery, blake, casey]);
    });
  });

  test('picking a person shows only their cards and saves the pick for that project only', async () => {
    // given
    withPeople([avery, blake]);
    const { result } = renderHook(() => useAssigneeFilter('DIG', cards));
    await waitFor(() => {
      expect(result.current.options).toHaveLength(3);
    });
    // when
    act(() => {
      result.current.setPick('a1');
    });
    // then
    expect(result.current.pick).toBe('a1');
    expect(result.current.shown.map((c) => c.key)).toEqual(['DIG-2']);
    expect(localStorage.getItem('maple.assignee.DIG')).toBe('a1');
    expect(renderHook(() => useAssigneeFilter('BEAR', cards)).result.current.pick).toBe('everyone');
  });

  test('unassigned shows only cards with no assignee', () => {
    // given
    withPeople([]);
    const { result } = renderHook(() => useAssigneeFilter('DIG', cards));
    // when
    act(() => {
      result.current.setPick('unassigned');
    });
    // then
    expect(result.current.shown.map((c) => c.key)).toEqual(['DIG-3']);
  });

  test('reads a saved pick', async () => {
    // given
    localStorage.setItem('maple.assignee.DIG', 'b2');
    withPeople([avery, blake]);
    // when
    const { result } = renderHook(() => useAssigneeFilter('DIG', cards));
    // then
    await waitFor(() => {
      expect(result.current.pick).toBe('b2');
    });
    expect(result.current.shown.map((c) => c.key)).toEqual(['DIG-1']);
  });

  test('a saved person with no sprint cards reads back once the people load', async () => {
    // given
    const dana: Assignee = { accountId: 'd4', name: 'Dana' };
    localStorage.setItem('maple.assignee.DIG', 'd4');
    withPeople([avery, dana]);
    // when
    const { result } = renderHook(() => useAssigneeFilter('DIG', cards));
    // then
    await waitFor(() => {
      expect(result.current.pick).toBe('d4');
    });
    expect(result.current.shown).toEqual([]);
  });

  test('reads a saved unassigned pick', () => {
    // given
    localStorage.setItem('maple.assignee.DIG', 'unassigned');
    withPeople([]);
    // when
    const { result } = renderHook(() => useAssigneeFilter('DIG', cards));
    // then
    expect(result.current.pick).toBe('unassigned');
    expect(result.current.shown.map((c) => c.key)).toEqual(['DIG-3']);
  });

  test('a saved person not among the options reads as everyone', async () => {
    // given
    localStorage.setItem('maple.assignee.DIG', 'gone');
    const people = vi.fn(() => Promise.resolve({ data: [avery], error: null, fetchedAt: null }));
    fakeMaple({ jira: { people } });
    // when
    const { result } = renderHook(() => useAssigneeFilter('DIG', cards));
    // then
    await waitFor(() => {
      expect(people).toHaveBeenCalledWith('DIG');
    });
    expect(result.current.pick).toBe('everyone');
    expect(result.current.shown).toEqual(cards);
  });

  test('a failed people fetch still lists the card assignees', async () => {
    // given
    const people = vi.fn(() =>
      Promise.resolve({ data: null, error: 'fetching project people: Jira returned 500', fetchedAt: null }),
    );
    fakeMaple({ jira: { people } });
    // when
    const { result } = renderHook(() => useAssigneeFilter('DIG', cards));
    // then
    await waitFor(() => {
      expect(people).toHaveBeenCalled();
    });
    expect(result.current.options).toEqual([avery, blake, casey]);
  });

  test('a storage error leaves it at everyone', () => {
    // given
    withPeople([avery]);
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    });
    // when
    const { result } = renderHook(() => useAssigneeFilter('DIG', cards));
    // then
    expect(result.current.pick).toBe('everyone');
    expect(() => {
      act(() => {
        result.current.setPick('a1');
      });
    }).not.toThrow();
  });
});
