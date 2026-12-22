import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { Card } from '@shared/types/jira/card';
import { card } from '@renderer/testing/sprintFixture';
import { DeleteCardsDialog } from './DeleteCardsDialog';

function setup(cards: readonly (string | Card)[], busy = false, me: string | null = 'a1') {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  render(
    <DeleteCardsDialog
      cards={cards.map((c) => (typeof c === 'string' ? card(c, 'To Do') : c))}
      me={me}
      busy={busy}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />,
  );
  return { onConfirm, onCancel };
}

describe('DeleteCardsDialog', () => {
  test('deletes every listed card by default', async () => {
    // given
    const { onConfirm } = setup(['DIG-1', 'DIG-2']);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Delete 2 cards' }));
    // then
    expect(screen.getByRole('dialog', { name: 'Delete cards?' })).toBeInTheDocument();
    expect(onConfirm).toHaveBeenCalledWith(['DIG-1', 'DIG-2']);
  });

  test('unticking a card keeps it', async () => {
    // given
    const { onConfirm } = setup(['DIG-1', 'DIG-2']);
    // when
    await userEvent.click(screen.getByRole('checkbox', { name: /DIG-1/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete 1 card' }));
    // then
    expect(onConfirm).toHaveBeenCalledWith(['DIG-2']);
  });

  test('ticking a card again puts it back in the list', async () => {
    // given
    const { onConfirm } = setup(['DIG-1', 'DIG-2']);
    // when
    await userEvent.click(screen.getByRole('checkbox', { name: /DIG-1/ }));
    await userEvent.click(screen.getByRole('checkbox', { name: /DIG-1/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete 2 cards' }));
    // then
    expect(onConfirm).toHaveBeenCalledWith(['DIG-1', 'DIG-2']);
  });

  test.each([
    { name: 'In Progress', risky: card('DIG-2', 'In Progress'), note: 'In Progress' },
    { name: 'In Review', risky: card('DIG-2', 'In Review'), note: 'In Review' },
    {
      name: "someone else's",
      risky: card('DIG-2', 'To Do', { assignee: { accountId: 'b2', name: 'Blake' } }),
      note: 'Assigned to Blake',
    },
  ])('a card that is $name starts unticked, says why, and can be ticked', async ({ risky, note }) => {
    // given
    const { onConfirm } = setup(['DIG-1', risky]);
    const box = screen.getByRole('checkbox', { name: /DIG-2/ });
    expect(box).not.toBeChecked();
    expect(screen.getByText(note)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete 1 card' })).toBeEnabled();
    // when
    await userEvent.click(box);
    await userEvent.click(screen.getByRole('button', { name: 'Delete 2 cards' }));
    // then
    expect(onConfirm).toHaveBeenCalledWith(['DIG-1', 'DIG-2']);
  });

  test('while it is unknown who I am, an assigned card starts unticked', () => {
    // given
    const assigned = card('DIG-1', 'To Do', { assignee: { accountId: 'a1', name: 'Avery' } });
    // when
    setup([assigned], false, null);
    // then
    expect(screen.getByRole('checkbox', { name: /DIG-1/ })).not.toBeChecked();
    expect(screen.getByText('Assigned to Avery')).toBeInTheDocument();
  });

  test('my own To Do card starts ticked with no note', () => {
    // given
    const mine = card('DIG-1', 'To Do', { assignee: { accountId: 'a1', name: 'Avery' } });
    // when
    setup([mine]);
    // then
    expect(screen.getByRole('checkbox', { name: /DIG-1/ })).toBeChecked();
    expect(screen.queryByText(/Assigned to|To Do/)).not.toBeInTheDocument();
  });

  test('Cancel deletes nothing', async () => {
    // given
    const { onConfirm, onCancel } = setup(['DIG-1']);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    // then
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  test('with nothing ticked the button says why it is off', async () => {
    // given
    setup(['DIG-1']);
    // when
    await userEvent.click(screen.getByRole('checkbox', { name: /DIG-1/ }));
    // then
    expect(screen.getByRole('button', { name: 'Delete 0 cards' })).toBeDisabled();
    expect(screen.getByText('Tick at least one card to delete')).toBeInTheDocument();
  });

  test('nothing can change or close while the cards are being deleted', () => {
    // given
    const keys = ['DIG-1'];
    // when
    setup(keys, true);
    // then
    expect(screen.getByRole('button', { name: 'Deleting…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(screen.getByRole('checkbox', { name: /DIG-1/ })).toBeDisabled();
    expect(screen.getByRole('dialog')).toHaveAttribute('closedby', 'none');
  });
});
