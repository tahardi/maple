import { act, renderHook } from '@testing-library/react';
import { useHomeView } from './useHomeView';

describe('useHomeView', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.unstubAllGlobals();
  });

  test('starts on the board and remembers the last view per project', () => {
    // given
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

  test('a storage error starts on the board and still switches', () => {
    // given
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    });
    const { result } = renderHook(() => useHomeView('DIG'));
    expect(result.current.view).toBe('board');
    // when
    act(() => {
      result.current.show('backlog');
    });
    // then
    expect(result.current.view).toBe('backlog');
  });
});
