import type { PrInfo } from '@shared/types/github/prInfo';
import { act, renderHook, waitFor } from '@testing-library/react';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import { usePrBadge } from './usePrBadge';

const FAILING: PrInfo = {
  number: 1,
  url: 'https://github.com/o/r/pull/1',
  title: 'PR',
  state: 'OPEN',
  deviations: null,
  needsTaylor: null,
  cardImpacts: null,
  body: '',
  headSha: 'abc',
  mergeable: 'MERGEABLE',
  checks: { passed: 1, failed: 1, pending: 0, total: 2, runs: [] },
};

describe('usePrBadge', () => {
  test('reads the polled PR for the tab', async () => {
    // given
    const get = vi.fn(() => Promise.resolve({ data: FAILING, error: null, fetchedAt: null }));
    fakeMaple({ pr: { get } });
    // when
    const { result } = renderHook(() => usePrBadge('t1'));
    // then
    await waitFor(() => {
      expect(result.current).toEqual({ tone: 'danger', text: 'Checks failing' });
    });
    expect(get).toHaveBeenCalledWith('t1');
  });

  test('rereads the PR every minute', async () => {
    // given
    vi.useFakeTimers();
    const green = { ...FAILING, checks: { ...FAILING.checks, failed: 0 } };
    const get = vi
      .fn<Window['maple']['pr']['get']>()
      .mockResolvedValueOnce({ data: FAILING, error: null, fetchedAt: null })
      .mockResolvedValue({ data: green, error: null, fetchedAt: null });
    fakeMaple({ pr: { get } });
    const { result } = renderHook(() => usePrBadge('t1'));
    // when
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    // then
    expect(result.current).toEqual({ tone: 'success', text: 'Ready to merge' });
    vi.useRealTimers();
  });

  test('without a tab it asks nothing', () => {
    // given
    const get = vi.fn(() => Promise.resolve({ data: FAILING, error: null, fetchedAt: null }));
    fakeMaple({ pr: { get } });
    // when
    const { result } = renderHook(() => usePrBadge(null));
    // then
    expect(result.current).toBeNull();
    expect(get).not.toHaveBeenCalled();
  });
});
