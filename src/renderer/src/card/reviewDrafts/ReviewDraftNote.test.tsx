import { render, screen } from '@testing-library/react';
import { draftComment } from '@renderer/testing/reviewDraftsFixture';
import { ReviewDraftNote } from './ReviewDraftNote';

describe('ReviewDraftNote', () => {
  test('shows a review draft labelled Draft with its text', () => {
    // given
    // when
    render(<ReviewDraftNote comment={draftComment()} />);
    // then
    expect(screen.getByText('Draft')).toBeInTheDocument();
    expect(screen.getByText('Check the length first.')).toBeInTheDocument();
    expect(screen.queryByText('Security')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  test.each([
    { severity: 'high' as const, label: 'High', tone: 'danger' },
    { severity: 'medium' as const, label: 'Medium', tone: 'warning' },
    { severity: 'low' as const, label: 'Low', tone: 'neutral' },
  ])('shows a security draft with Security and its severity $severity', ({ severity, label, tone }) => {
    // given
    // when
    render(<ReviewDraftNote comment={draftComment({ kind: 'security', severity })} />);
    // then
    expect(screen.getByText('Draft')).toBeInTheDocument();
    expect(screen.getByText('Security')).toHaveAttribute('data-tone', 'danger');
    expect(screen.getByText(label)).toHaveAttribute('data-tone', tone);
  });

  test('shows the text as plain text, not Markdown', () => {
    // given
    // when
    render(<ReviewDraftNote comment={draftComment({ body: '**x**' })} />);
    // then
    expect(screen.getByText('**x**')).toBeInTheDocument();
  });
});
