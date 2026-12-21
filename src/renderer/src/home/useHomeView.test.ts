import { act, renderHook } from '@testing-library/react';
import { useHomeView } from './useHomeView';

describe('useHomeView', () => {
  test('starts on the board and remembers the last view per project', () => {
    // given
    localStorage.clear();
    const first = renderHook(() => useHomeView('DIG'));
    expect(first.result.current.view).toBe('board');
    // when
    act(() => {
      first.result.current.show('backlog');
    });
    // then
    expect(first.result.current.view).toBe('backlog');
    expect(renderHook(() => useHomeView('DIG')).result.current.view).toBe('backlog');
    expect(renderHook(() => useHomeView('HALO')).result.current.view).toBe('board');
  });
});
