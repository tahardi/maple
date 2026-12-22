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
    const open = vi.fn<Window['maple']['pr']['open']>().mockResolvedValueOnce([FAILING]).mockResolvedValue([green]);
    fakeMaple({ pr: { open } });
    const { result } = renderHook(() => usePrBadge('t1'));
    // when
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    // then
    expect(result.current).toEqual({ tone: 'success', text: 'Ready to merge' });
  });

  test('shows the worst state across all open PRs', async () => {
    // given
    const green = { ...FAILING, checks: { ...FAILING.checks, failed: 0 } };
    const get = vi.fn(() => Promise.resolve(fetched(green)));
    const open = vi.fn(() => Promise.resolve([green, { ...FAILING, url: 'https://github.com/o/other/pull/2' }]));
    fakeMaple({ pr: { get, open } });
    // when
    const { result } = renderHook(() => usePrBadge('t1'));
    // then
    await waitFor(() => {
      expect(result.current).toEqual({ tone: 'danger', text: 'Checks failing' });
    });
    expect(open).toHaveBeenCalledWith('t1');
  });

  test('shows Merged once no PR is open', async () => {
    // given
    const get = vi.fn(() => Promise.resolve(fetched({ ...FAILING, state: 'MERGED' })));
    fakeMaple({ pr: { get, open: () => Promise.resolve([]) } });
    // when
    const { result } = renderHook(() => usePrBadge('t1'));
    // then
    await waitFor(() => {
      expect(result.current).toEqual({ tone: 'success', text: 'Merged' });
    });
  });

  test('shows no badge when one of the PRs cannot be read', async () => {
    // given
    const green = { ...FAILING, checks: { ...FAILING.checks, failed: 0 } };
    const open = vi.fn(() => Promise.reject(new Error('listing open PRs: boom')));
    fakeMaple({ pr: { get: () => Promise.resolve(fetched(green)), open } });
    // when
    const { result } = renderHook(() => usePrBadge('t1'));
    await act(() => Promise.resolve());
    // then
    expect(open).toHaveBeenCalledTimes(1);
    expect(result.current).toBeNull();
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
    const open = vi
      .fn<Window['maple']['pr']['open']>()
      .mockRejectedValueOnce(new Error('listing open PRs: boom'))
      .mockResolvedValueOnce([FAILING])
      .mockRejectedValue(new Error('listing open PRs: boom'));
    fakeMaple({ pr: { open } });
    const { result } = renderHook(() => usePrBadge('t1'));
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(result.current).toBeNull();
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    // when
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    // then
    expect(open).toHaveBeenCalledTimes(3);
    expect(result.current).toEqual({ tone: 'danger', text: 'Checks failing' });
  });

  test('another tab drops the old badge, its late result, and its timer', async () => {
    // given
    vi.useFakeTimers();
    let finishOld: () => void = () => undefined;
    const open = vi
      .fn<Window['maple']['pr']['open']>()
      .mockResolvedValueOnce([FAILING])
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishOld = () => {
              resolve([FAILING]);
            };
          }),
      )
      .mockResolvedValue([]);
    fakeMaple({ pr: { open } });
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
    expect(open.mock.calls).toEqual([['t1'], ['t1'], ['t2'], ['t2']]);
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
