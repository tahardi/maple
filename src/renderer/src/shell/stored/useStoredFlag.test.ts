import { act, renderHook } from '@testing-library/react';
import { useStoredFlag } from './useStoredFlag';

const KEY = 'maple.testFlag';

describe('useStoredFlag', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  test.each([
    { saved: 'true', initial: true, want: true },
    { saved: 'true', initial: false, want: true },
    { saved: 'false', initial: true, want: false },
    { saved: 'false', initial: false, want: false },
    { saved: null, initial: true, want: true },
    { saved: null, initial: false, want: false },
    { saved: 'junk', initial: true, want: true },
    { saved: 'junk', initial: false, want: false },
  ])('starts at $want when saved is $saved and the default is $initial', ({ saved, initial, want }) => {
    // given
    if (saved !== null) {
      localStorage.setItem(KEY, saved);
    }
    // when
    const { result } = renderHook(() => useStoredFlag(KEY, initial));
    // then
    expect(result.current[0]).toBe(want);
  });

  test('saves nothing until the flag changes', () => {
    // given
    const { result } = renderHook(() => useStoredFlag(KEY, true));
    // when
    const flag = result.current[0];
    // then
    expect(flag).toBe(true);
    expect(localStorage.getItem(KEY)).toBeNull();
  });

  test('saves each change', () => {
    // given
    const { result } = renderHook(() => useStoredFlag(KEY, true));
    // when
    act(() => {
      result.current[1](false);
    });
    // then
    expect(result.current[0]).toBe(false);
    expect(localStorage.getItem(KEY)).toBe('false');
  });

  test('works when storage throws', () => {
    // given
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('denied');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('denied');
    });
    // when
    const { result } = renderHook(() => useStoredFlag(KEY, true));
    // then
    expect(result.current[0]).toBe(true);
    // when
    act(() => {
      result.current[1]((f) => !f);
    });
    // then
    expect(result.current[0]).toBe(false);
  });
});
