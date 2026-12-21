import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { card } from '@renderer/testing/sprintFixture';
import { DeleteCardsDialog } from './DeleteCardsDialog';

function setup(keys: readonly string[], busy = false) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  render(
    <DeleteCardsDialog
      cards={keys.map((key) => card(key, 'To Do'))}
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
