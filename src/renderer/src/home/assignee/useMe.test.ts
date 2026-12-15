import { act, renderHook, waitFor } from '@testing-library/react';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import { useMe } from './useMe';

describe('useMe', () => {
  test('starts at null then reads the account id', async () => {
    // given
    const me = vi.fn(() => Promise.resolve('a1'));
    fakeMaple({ jira: { me } });
    // when
    const { result, rerender } = renderHook(() => useMe());
    // then
    expect(result.current).toBeNull();
    await waitFor(() => {
      expect(result.current).toBe('a1');
    });
    rerender();
    expect(me).toHaveBeenCalledOnce();
  });

  test('stays null when the lookup fails', async () => {
    // given
    const me = vi.fn(() => Promise.reject(new Error('invoking jira:me: closed')));
    fakeMaple({ jira: { me } });
    // when
    const { result } = renderHook(() => useMe());
    await act(async () => {
      await Promise.resolve();
    });
    // then
    expect(me).toHaveBeenCalledOnce();
    expect(result.current).toBeNull();
  });
});
