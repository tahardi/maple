import type { PrInfo } from '@shared/types/github/prInfo';
import type { Fetched } from '@shared/types/app/fetched';
import type { ReviewDrafts } from '@shared/types/reviews/reviewDrafts';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import { draftComment, reviewDrafts } from '@renderer/testing/reviewDraftsFixture';
import { SubmitReviewButtons } from './SubmitReviewButtons';

const head = 'a'.repeat(40);
const pr: PrInfo = {
  number: 13,
  url: 'https://github.com/tahardi/maple/pull/13',
  title: '[MPL-20] File Tree',
  state: 'OPEN',
  deviations: null,
  needsTaylor: null,
  cardImpacts: null,
  body: '',
  headSha: head,
  mergeable: 'MERGEABLE',
  checks: { passed: 0, failed: 0, pending: 0, total: 0, runs: [] },
};
const fetched = (data: ReviewDrafts | null): Fetched<ReviewDrafts> => ({ data, error: null, fetchedAt: null });
const two = fetched(reviewDrafts([draftComment(), draftComment({ id: 'c2' })]));
const props = { tabId: 't1', pr, drafts: two, dot: 'ready' as const };

const click = (name: string) => userEvent.click(screen.getByRole('button', { name }));
const confirm = (name: string) => userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name }));

describe('SubmitReviewButtons', () => {
  test('shows Approve and Request changes', () => {
    // given
    // when
    render(<SubmitReviewButtons {...props} />);
    // then
    expect(screen.getByRole('button', { name: 'Approve…' })).toHaveAttribute('data-variant', 'primary');
    expect(screen.getByRole('button', { name: 'Request changes…' })).toBeEnabled();
  });

  test.each([
    { button: 'Approve…', title: 'Approve maple PR #13?', drafts: two, count: '2 comments' },
    {
      button: 'Request changes…',
      title: 'Request changes on maple PR #13?',
      drafts: fetched(reviewDrafts([draftComment()])),
      count: '1 comment',
    },
  ])('asks to confirm $button with the head, comment count, and summary', async ({ button, title, drafts, count }) => {
    // given
    const submitReview = vi.fn(() => Promise.resolve());
    fakeMaple({ pr: { submitReview } });
    render(<SubmitReviewButtons {...props} drafts={drafts} />);
    // when
    await click(button);
    // then
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: title })).toBeInTheDocument();
    expect(dialog).toHaveTextContent(`Posts one review as you at aaaaaaa with ${count}. It never merges. Looks close.`);
    expect(submitReview).not.toHaveBeenCalled();
  });

  test.each([
    { button: 'Approve…', confirmLabel: 'Approve', event: 'APPROVE' },
    { button: 'Request changes…', confirmLabel: 'Request changes', event: 'REQUEST_CHANGES' },
  ])('confirming $button posts the drafts it showed', async ({ button, confirmLabel, event }) => {
    // given
    const submitReview = vi.fn(() => Promise.resolve());
    fakeMaple({ pr: { submitReview } });
    render(<SubmitReviewButtons {...props} />);
    await click(button);
    // when
    await confirm(confirmLabel);
    // then
    expect(submitReview).toHaveBeenCalledExactlyOnceWith('t1', event, two.data);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('blocks both buttons while posting', async () => {
    // given
    fakeMaple({ pr: { submitReview: vi.fn(() => new Promise<void>(() => undefined)) } });
    render(<SubmitReviewButtons {...props} />);
    await click('Approve…');
    // when
    await confirm('Approve');
    // then
    expect(screen.getByRole('button', { name: 'Posting…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Request changes…' })).toBeDisabled();
    expect(screen.getByText('Posting a review')).toBeVisible();
  });

  test('shows why a button is disabled', () => {
    // given
    const drafts = fetched({ ...reviewDrafts([draftComment()]), summary: '' });
    // when
    render(<SubmitReviewButtons {...props} drafts={drafts} />);
    // then
    expect(screen.getByRole('button', { name: 'Approve…' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Request changes…' })).toBeDisabled();
    expect(screen.getByText('Request changes needs a summary')).toBeVisible();
  });

  test.each([
    { name: 'the drafts change', next: { drafts: fetched(reviewDrafts([draftComment({ body: 'New.' })])) } },
    { name: 'Claude starts working', next: { dot: 'working' as const } },
  ])('closes the dialog for good when $name', async ({ next }) => {
    // given
    const { rerender } = render(<SubmitReviewButtons {...props} />);
    await click('Approve…');
    // when
    rerender(<SubmitReviewButtons {...props} {...next} />);
    rerender(<SubmitReviewButtons {...props} />);
    // then
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('keeps the dialog open when the same drafts are read again', async () => {
    // given
    const { rerender } = render(<SubmitReviewButtons {...props} />);
    await click('Approve…');
    // when
    rerender(<SubmitReviewButtons {...props} drafts={structuredClone(two)} />);
    // then
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  test('shows the error when posting fails', async () => {
    // given
    fakeMaple({
      pr: {
        submitReview: vi.fn(() =>
          Promise.reject(
            new Error("Error invoking remote method 'pr:submitReview': Error: submitting review: posting: offline"),
          ),
        ),
      },
    });
    render(<SubmitReviewButtons {...props} />);
    await click('Approve…');
    // when
    await confirm('Approve');
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('submitting review: posting: offline');
    expect(screen.getByRole('button', { name: 'Approve…' })).toBeEnabled();
  });
});
