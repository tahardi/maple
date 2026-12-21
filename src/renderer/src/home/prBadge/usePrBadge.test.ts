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

const fetched = (data: PrInfo | null) => ({ data, error: null, fetchedAt: null });

describe('usePrBadge', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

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
  });

  test('a tab with no PR shows no badge', async () => {
    // given
    const get = vi.fn(() => Promise.resolve(fetched(null)));
    fakeMaple({ pr: { get } });
    // when
    const { result } = renderHook(() => usePrBadge('t1'));
    await act(() => Promise.resolve());
    // then
    expect(get).toHaveBeenCalledTimes(1);
    expect(result.current).toBeNull();
  });

  test('a rejected read keeps the last badge', async () => {
    // given
    vi.useFakeTimers();
    const get = vi
      .fn<Window['maple']['pr']['get']>()
      .mockRejectedValueOnce(new Error('reading PR: boom'))
      .mockResolvedValueOnce(fetched(FAILING))
      .mockRejectedValue(new Error('reading PR: boom'));
    fakeMaple({ pr: { get } });
    const { result } = renderHook(() => usePrBadge('t1'));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(result.current).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    // when
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    // then
    expect(get).toHaveBeenCalledTimes(3);
    expect(result.current).toEqual({ tone: 'danger', text: 'Checks failing' });
  });

  test('another tab drops the old badge, its late result, and its timer', async () => {
    // given
    vi.useFakeTimers();
    let finishOld: () => void = () => undefined;
    const get = vi
      .fn<Window['maple']['pr']['get']>()
      .mockResolvedValueOnce(fetched(FAILING))
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishOld = () => {
              resolve(fetched(FAILING));
            };
          }),
      )
      .mockResolvedValue(fetched(null));
    fakeMaple({ pr: { get } });
    const { result, rerender } = renderHook(({ tabId }) => usePrBadge(tabId), { initialProps: { tabId: 't1' } });
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(result.current).not.toBeNull();
    // when
    rerender({ tabId: 't2' });
    // then
    expect(result.current).toBeNull();
    // when
    finishOld();
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    // then
    expect(result.current).toBeNull();
    expect(get.mock.calls).toEqual([['t1'], ['t1'], ['t2'], ['t2']]);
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
