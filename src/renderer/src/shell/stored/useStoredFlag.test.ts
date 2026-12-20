import { act, renderHook } from '@testing-library/react';
import { useStoredFlag } from './useStoredFlag';

describe('useStoredFlag', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  test.each([
    { saved: null, initial: true, want: true },
    { saved: null, initial: false, want: false },
    { saved: 'true', initial: false, want: true },
    { saved: 'false', initial: true, want: false },
    { saved: 'maybe', initial: true, want: true },
  ])('starts at $want when saved is $saved and the default is $initial', ({ saved, initial, want }) => {
    // given
    if (saved !== null) {
      localStorage.setItem('maple.flag', saved);
    }
    // when
    const { result } = renderHook(() => useStoredFlag('maple.flag', initial));
    // then
    expect(result.current[0]).toBe(want);
  });

  test('saves each change', () => {
    // given
    const { result } = renderHook(() => useStoredFlag('maple.flag', false));
    // when
    act(() => {
      result.current[1]((now) => !now);
    });
    // then
    expect(result.current[0]).toBe(true);
    expect(localStorage.getItem('maple.flag')).toBe('true');
  });

  test('works when storage throws', () => {
    // given
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('reading storage: blocked');
    });
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('writing storage: blocked');
    });
    const { result } = renderHook(() => useStoredFlag('maple.flag', true));
    // when
    act(() => {
      result.current[1](() => false);
    });
    // then
    expect(result.current[0]).toBe(false);
  });
});
