import { renderHook, waitFor } from '@testing-library/react';
import type { PrInfo } from '@shared/types/github/prInfo';
import { describe, expect, test, vi } from 'vitest';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import { usePrBadge } from './usePrBadge';

const PR: PrInfo = {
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
    const get = vi.fn(() => Promise.resolve({ data: PR, error: null, fetchedAt: null }));
    fakeMaple({ pr: { get } });
    // when
    const { result } = renderHook(() => usePrBadge('t1'));
    // then
    await waitFor(() => {
      expect(result.current).toEqual({ tone: 'danger', text: 'Checks failing' });
    });
    expect(get).toHaveBeenCalledWith('t1');
  });

  test('without a tab it asks nothing', () => {
    // given
    const get = vi.fn();
    fakeMaple({ pr: { get } });
    // when
    const { result } = renderHook(() => usePrBadge(null));
    // then
    expect(result.current).toBeNull();
    expect(get).not.toHaveBeenCalled();
  });
});
