import type { PrHead } from '@shared/types/github/prHead';
import type { PrInfo } from '@shared/types/github/prInfo';
import type { Review } from '@shared/types/github/review';
import { act, renderHook, waitFor } from '@testing-library/react';
import { fakeMaple } from '../../testing/fakeMaple';
import { useApproveFlow } from './useApproveFlow';

type Props = {
  review: Review | null;
  unviewed: number;
  undecided?: number;
  blocked?: boolean;
  shownUrl?: string | null;
  open?: readonly PrInfo[];
};

const MERGES = 'Approves and merges maple PR #13 at h1.';
const SHOWN_URL = 'https://github.com/tahardi/maple/pull/13';

function prAt(url: string, number: number, headSha: string): PrInfo {
  return {
    number,
    url,
    title: 'title',
    state: 'OPEN',
    deviations: null,
    needsTaylor: null,
    cardImpacts: null,
    body: '',
    headSha,
    mergeable: 'MERGEABLE',
    checks: { passed: 0, failed: 0, pending: 0, total: 0, runs: [] },
  };
}

const shown = prAt(SHOWN_URL, 13, 'h0');

function reviewAt(headSha: string): Review {
  return { number: 13, headSha, baseSha: 'base', added: 1, removed: 0, files: [] };
}

function renderFlow(initialProps: Props) {
  return renderHook(
    ({ review, unviewed, undecided, blocked, shownUrl, open }: Props) =>
      useApproveFlow(
        't1',
        review,
        unviewed,
        undecided ?? 0,
        blocked ?? false,
        shownUrl === undefined ? SHOWN_URL : shownUrl,
        open ?? [shown],
      ),
    { initialProps },
  );
}

function fakeApprove() {
  const approve = vi.fn<(tabId: string, heads: readonly PrHead[]) => Promise<void>>(() => Promise.resolve());
  fakeMaple({ pr: { approve } });
  return approve;
}

function failingApprove() {
  return fakeMaple({
    pr: {
      approve: vi.fn(() =>
        Promise.reject(new Error("Error invoking remote method 'pr:approve': Error: approving PR: offline")),
      ),
    },
  });
}

type Flow = { current: ReturnType<typeof useApproveFlow> };

function approveAndConfirm(result: Flow) {
  act(() => {
    result.current.approve();
  });
  act(() => {
    result.current.confirm();
  });
}

describe('useApproveFlow', () => {
  test('confirm approves every open PR, the shown one at the review head and the rest at their listed head', () => {
    // given
    const approve = fakeApprove();
    const other = prAt('https://github.com/tahardi/dotclaude/pull/2', 2, 'bbbbbbbbb');
    const { result } = renderFlow({ review: reviewAt('h1'), unviewed: 0, open: [shown, other] });
    act(() => {
      result.current.approve();
    });
    expect(result.current.dialog?.title).toBe('Approve & merge 2 PRs?');
    // when
    act(() => {
      result.current.confirm();
    });
    // then
    expect(approve).toHaveBeenCalledWith('t1', [
      { url: SHOWN_URL, headSha: 'h1' },
      { url: other.url, headSha: 'bbbbbbbbb' },
    ]);
  });

  test('confirm approves the other open PRs when the shown one is merged', () => {
    // given
    const approve = fakeApprove();
    const other = prAt('https://github.com/tahardi/dotclaude/pull/2', 2, 'bbbbbbbbb');
    const { result } = renderFlow({ review: null, unviewed: 0, shownUrl: null, open: [other] });
    // when
    approveAndConfirm(result);
    // then
    expect(approve).toHaveBeenCalledWith('t1', [{ url: other.url, headSha: 'bbbbbbbbb' }]);
  });

  test.each([
    { name: 'nothing open', undecided: 0, unviewed: 0, body: MERGES, danger: false },
    {
      name: 'two undecided findings',
      undecided: 2,
      unviewed: 0,
      body: `2 findings not decided. ${MERGES}`,
      danger: true,
    },
    {
      name: 'two unviewed files',
      undecided: 0,
      unviewed: 2,
      body: `2 changed files not viewed. ${MERGES}`,
      danger: true,
    },
  ])('approve with $name always asks first', ({ undecided, unviewed, body, danger }) => {
    // given
    const approve = fakeApprove();
    const { result } = renderFlow({ review: reviewAt('h1'), unviewed, undecided });
    // when
    act(() => {
      result.current.approve();
    });
    // then
    expect(result.current.dialog).toEqual({ title: 'Approve & merge maple PR #13?', body, danger });
    expect(approve).not.toHaveBeenCalled();
  });

  test('confirm merges with undecided findings', () => {
    // given
    const approve = fakeApprove();
    const { result } = renderFlow({ review: reviewAt('h1'), unviewed: 0, undecided: 1 });
    act(() => {
      result.current.approve();
    });
    expect(result.current.dialog?.body).toBe(`1 finding not decided. ${MERGES}`);
    // when
    act(() => {
      result.current.confirm();
    });
    // then
    expect(result.current.dialog).toBeNull();
    expect(approve).toHaveBeenCalledWith('t1', [{ url: SHOWN_URL, headSha: 'h1' }]);
  });

  test('confirm approves the reviewed head and closes the dialog', () => {
    // given
    const approve = fakeApprove();
    const { result } = renderFlow({ review: reviewAt('h1'), unviewed: 1 });
    // when
    approveAndConfirm(result);
    // then
    expect(result.current.dialog).toBeNull();
    expect(approve).toHaveBeenCalledWith('t1', [{ url: SHOWN_URL, headSha: 'h1' }]);
  });

  test('the dialog closes and confirm approves nothing once a blocker appears', () => {
    // given
    const approve = fakeApprove();
    const { result, rerender } = renderFlow({ review: reviewAt('h1'), unviewed: 0 });
    act(() => {
      result.current.approve();
    });
    // when
    rerender({ review: reviewAt('h1'), unviewed: 0, blocked: true });
    act(() => {
      result.current.confirm();
    });
    // then
    expect(result.current.dialog).toBeNull();
    expect(approve).not.toHaveBeenCalled();
  });

  test('the dialog stays closed when the blocker clears', () => {
    // given
    fakeApprove();
    const { result, rerender } = renderFlow({ review: reviewAt('h1'), unviewed: 0 });
    act(() => {
      result.current.approve();
    });
    rerender({ review: reviewAt('h1'), unviewed: 0, blocked: true });
    // when
    rerender({ review: reviewAt('h1'), unviewed: 0, blocked: false });
    // then
    expect(result.current.dialog).toBeNull();
  });

  test('cancel closes the dialog without approving', () => {
    // given
    const approve = fakeApprove();
    const { result } = renderFlow({ review: reviewAt('h1'), unviewed: 1 });
    act(() => {
      result.current.approve();
    });
    // when
    act(() => {
      result.current.cancel();
    });
    // then
    expect(result.current.dialog).toBeNull();
    expect(approve).not.toHaveBeenCalled();
  });

  test('a failed approve shows its message without the IPC prefix', async () => {
    // given
    failingApprove();
    const { result } = renderFlow({ review: reviewAt('h1'), unviewed: 0 });
    // when
    approveAndConfirm(result);
    // then
    await waitFor(() => {
      expect(result.current.error).toBe('approving PR: offline');
    });
  });

  test('the error hides when the review moves to a new commit', async () => {
    // given
    failingApprove();
    const { result, rerender } = renderFlow({ review: reviewAt('h1'), unviewed: 0 });
    approveAndConfirm(result);
    await waitFor(() => {
      expect(result.current.error).not.toBeNull();
    });
    // when
    rerender({ review: reviewAt('h2'), unviewed: 0 });
    // then
    expect(result.current.error).toBeNull();
  });

  test('the error stays when the tab shows another worktree with its own PR', async () => {
    // given
    failingApprove();
    const other = prAt('https://github.com/tahardi/dotclaude/pull/2', 2, 'bbbbbbbbb');
    const listed = [{ ...shown, headSha: 'h1' }, other];
    const { result, rerender } = renderFlow({ review: reviewAt('h1'), unviewed: 0, open: listed });
    approveAndConfirm(result);
    await waitFor(() => {
      expect(result.current.error).not.toBeNull();
    });
    // when
    rerender({ review: reviewAt('bbbbbbbbb'), unviewed: 0, shownUrl: other.url, open: listed });
    // then
    expect(result.current.error).toBe('approving PR: offline');
    // when
    rerender({ review: null, unviewed: 0, shownUrl: other.url, open: listed });
    // then
    expect(result.current.error).toBe('approving PR: offline');
  });

  test('the error hides when another open PR moves to a new commit', async () => {
    // given
    failingApprove();
    const other = prAt('https://github.com/tahardi/dotclaude/pull/2', 2, 'bbbbbbbbb');
    const { result, rerender } = renderFlow({ review: reviewAt('h1'), unviewed: 0, open: [shown, other] });
    approveAndConfirm(result);
    await waitFor(() => {
      expect(result.current.error).not.toBeNull();
    });
    // when
    rerender({ review: reviewAt('h1'), unviewed: 0, open: [shown, { ...other, headSha: 'ccccccccc' }] });
    // then
    expect(result.current.error).toBeNull();
  });

  test('the error stays once the shown PR merges and its review goes away', async () => {
    // given
    failingApprove();
    const { result, rerender } = renderFlow({ review: reviewAt('h1'), unviewed: 0 });
    approveAndConfirm(result);
    await waitFor(() => {
      expect(result.current.error).not.toBeNull();
    });
    // when
    rerender({ review: null, unviewed: 0, shownUrl: null, open: [] });
    // then
    expect(result.current.error).toBe('approving PR: offline');
  });

  test('clearError removes the error', async () => {
    // given
    failingApprove();
    const { result } = renderFlow({ review: reviewAt('h1'), unviewed: 0 });
    approveAndConfirm(result);
    await waitFor(() => {
      expect(result.current.error).not.toBeNull();
    });
    // when
    act(() => {
      result.current.clearError();
    });
    // then
    expect(result.current.error).toBeNull();
  });

  test('the dialog closes when the review moves to a new commit', () => {
    // given
    const approve = fakeApprove();
    const { result, rerender } = renderFlow({ review: reviewAt('h1'), unviewed: 1 });
    act(() => {
      result.current.approve();
    });
    // when
    rerender({ review: reviewAt('h2'), unviewed: 1 });
    // then
    expect(result.current.dialog).toBeNull();
    expect(approve).not.toHaveBeenCalled();
  });

  test('approving again clears the last error', async () => {
    // given
    const maple = failingApprove();
    const { result } = renderFlow({ review: reviewAt('h1'), unviewed: 0 });
    approveAndConfirm(result);
    await waitFor(() => {
      expect(result.current.error).not.toBeNull();
    });
    maple.pr.approve = vi.fn(() => new Promise<void>(() => undefined));
    // when
    approveAndConfirm(result);
    // then
    expect(result.current.error).toBeNull();
  });

  test('approve does nothing without a review', () => {
    // given
    const approve = fakeApprove();
    const { result } = renderFlow({ review: null, unviewed: 2 });
    // when
    act(() => {
      result.current.approve();
    });
    // then
    expect(result.current.dialog).toBeNull();
    expect(approve).not.toHaveBeenCalled();
  });

  test.each([
    { name: 'resolves', outcome: () => Promise.resolve() },
    { name: 'rejects', outcome: () => Promise.reject(new Error('approving PR: offline')) },
  ])('approving is true until the approve call $name', async ({ outcome }) => {
    // given
    let settle: () => void = () => undefined;
    fakeMaple({
      pr: {
        approve: vi.fn(
          () =>
            new Promise<void>((resolve, reject) => {
              settle = () => {
                outcome().then(resolve, reject);
              };
            }),
        ),
      },
    });
    const { result } = renderFlow({ review: reviewAt('h1'), unviewed: 0 });
    // when
    approveAndConfirm(result);
    // then
    expect(result.current.approving).toBe(true);
    // when
    act(() => {
      settle();
    });
    // then
    await waitFor(() => {
      expect(result.current.approving).toBe(false);
    });
  });

  test('approving covers the whole tab while a merge runs', () => {
    // given
    fakeMaple({ pr: { approve: vi.fn(() => new Promise<void>(() => undefined)) } });
    const { result, rerender } = renderFlow({ review: reviewAt('h1'), unviewed: 0 });
    approveAndConfirm(result);
    // when
    rerender({ review: reviewAt('h2'), unviewed: 0 });
    // then
    expect(result.current.approving).toBe(true);
  });

  test('the dialog closes when another open PR moves to a new commit', () => {
    // given
    const approve = fakeApprove();
    const other = prAt('https://github.com/tahardi/dotclaude/pull/2', 2, 'bbbbbbbbb');
    const { result, rerender } = renderFlow({
      review: reviewAt('h1'),
      unviewed: 0,
      open: [shown, other],
    });
    act(() => {
      result.current.approve();
    });
    // when
    rerender({
      review: reviewAt('h1'),
      unviewed: 0,
      open: [shown, { ...other, headSha: 'ccccccccc' }],
    });
    act(() => {
      result.current.confirm();
    });
    // then
    expect(result.current.dialog).toBeNull();
    expect(approve).not.toHaveBeenCalled();
  });

  test('confirm sends nothing while an open PR has no head to approve at', () => {
    // given
    const approve = fakeApprove();
    const other = prAt('https://github.com/tahardi/dotclaude/pull/2', 2, 'bbbbbbbbb');
    const { result } = renderFlow({ review: null, unviewed: 0, open: [shown, other] });
    // when
    approveAndConfirm(result);
    // then
    expect(result.current.dialog).toBeNull();
    expect(approve).not.toHaveBeenCalled();
  });
});
