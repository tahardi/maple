import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Card } from '@shared/types/jira/card';
import { describe, expect, test, vi } from 'vitest';
import { DeleteCardsDialog } from './DeleteCardsDialog';

function card(key: string): Card {
  return {
    key,
    summary: `Summary ${key}`,
    status: 'To Do',
    points: null,
    labels: [],
    blockedBy: [],
    epic: null,
    assignee: null,
    descriptionMd: '',
    url: '',
  };
}

describe('DeleteCardsDialog', () => {
  test('deletes every listed card by default', async () => {
    // given
    const onConfirm = vi.fn();
    render(
      <DeleteCardsDialog
        cards={[card('DIG-1'), card('DIG-2')]}
        busy={false}
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />,
    );
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Delete 2 cards' }));
    // then
    expect(onConfirm).toHaveBeenCalledWith(['DIG-1', 'DIG-2']);
  });

  test('unticking a card keeps it', async () => {
    // given
    const onConfirm = vi.fn();
    render(
      <DeleteCardsDialog
        cards={[card('DIG-1'), card('DIG-2')]}
        busy={false}
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />,
    );
    // when
    await userEvent.click(screen.getByRole('checkbox', { name: /DIG-1/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete 1 card' }));
    // then
    expect(onConfirm).toHaveBeenCalledWith(['DIG-2']);
  });

  test('with nothing ticked the button says why it is off', async () => {
    // given
    render(<DeleteCardsDialog cards={[card('DIG-1')]} busy={false} onConfirm={vi.fn()} onCancel={vi.fn()} />);
    // when
    await userEvent.click(screen.getByRole('checkbox', { name: /DIG-1/ }));
    // then
    expect(screen.getByRole('button', { name: 'Delete 0 cards' })).toBeDisabled();
    expect(screen.getByText('Tick at least one card to delete')).toBeVisible();
  });
});
