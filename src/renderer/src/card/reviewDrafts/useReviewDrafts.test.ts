import { act, renderHook, waitFor } from '@testing-library/react';
import type { Fetched } from '@shared/types/app/fetched';
import type { ReviewDrafts } from '@shared/types/reviews/reviewDrafts';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import { draftComment, reviewDrafts } from '@renderer/testing/reviewDraftsFixture';
import { useReviewDrafts } from './useReviewDrafts';

function setup(results: Fetched<ReviewDrafts>[]) {
  const changed: { value: () => void } = { value: () => undefined };
  const drafts = vi.fn<(tabId: string) => Promise<Fetched<ReviewDrafts>>>();
  for (const result of results) {
    drafts.mockResolvedValueOnce(result);
  }
  const onChanged = vi.fn((cb: () => void) => {
    changed.value = cb;
    return vi.fn();
  });
  fakeMaple({ reviews: { drafts, onChanged } });
  return { changed, drafts };
}

const first = { data: reviewDrafts([draftComment()]), error: null, fetchedAt: '2026-12-16T12:00:00.000Z' };
const second = {
  data: reviewDrafts([draftComment(), draftComment({ id: 'c2' })]),
  error: null,
  fetchedAt: '2026-12-16T12:01:00.000Z',
};

describe('useReviewDrafts', () => {
  test('reads the review drafts for the tab', async () => {
    // given
    const { drafts } = setup([first]);
    // when
    const { result } = renderHook(() => useReviewDrafts('t1'));
    // then
    await waitFor(() => {
      expect(result.current).toEqual(first);
    });
    expect(drafts).toHaveBeenCalledWith('t1');
  });

  test('reloads when the review drafts change', async () => {
    // given
    const { changed } = setup([first, second]);
    const { result } = renderHook(() => useReviewDrafts('t1'));
    await waitFor(() => {
      expect(result.current).toEqual(first);
    });
    // when
    act(() => {
      changed.value();
    });
    // then
    await waitFor(() => {
      expect(result.current).toEqual(second);
    });
  });

  test('shows a failed read as its error', async () => {
    // given
    const { drafts } = setup([]);
    drafts.mockRejectedValue(
      new Error("Error invoking remote method 'reviews:drafts': Error: reading review drafts: boom"),
    );
    // when
    const { result } = renderHook(() => useReviewDrafts('t1'));
    // then
    await waitFor(() => {
      expect(result.current).toEqual({ data: null, error: 'reading review drafts: boom', fetchedAt: null });
    });
  });
});
