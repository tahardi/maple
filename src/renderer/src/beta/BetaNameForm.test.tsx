import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { BetaNameForm } from './BetaNameForm';

function setup(busy = false) {
  const onStart = vi.fn();
  const onCancel = vi.fn();
  render(<BetaNameForm busy={busy} onStart={onStart} onCancel={onCancel} />);
  return { onStart, onCancel };
}

describe('BetaNameForm', () => {
  test('shows the fixed Beta: prefix before the name box', () => {
    // given
    setup();
    // when
    const prefix = screen.getByText('Beta:');
    // then
    expect(screen.getByText('Name the new session')).toBeInTheDocument();
    expect(prefix.compareDocumentPosition(screen.getByRole('textbox', { name: 'Session name' }))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(screen.getByRole('textbox', { name: 'Session name' })).toHaveAttribute('maxLength', '60');
  });

  test('Start is disabled with a visible reason until a name is typed', async () => {
    // given
    setup();
    expect(screen.getByRole('button', { name: 'Start' })).toBeDisabled();
    expect(screen.getByText('Type a name first')).toBeVisible();
    // when
    await userEvent.type(screen.getByRole('textbox', { name: 'Session name' }), 'x');
    // then
    expect(screen.getByRole('button', { name: 'Start' })).toBeEnabled();
    expect(screen.queryByText('Type a name first')).not.toBeInTheDocument();
  });

  test.each(['Enter', 'Start'])('Enter or Start sends the trimmed name: %s', async (how) => {
    // given
    const { onStart } = setup();
    await userEvent.type(screen.getByRole('textbox', { name: 'Session name' }), '  fix tabs  ');
    // when
    if (how === 'Enter') {
      await userEvent.keyboard('{Enter}');
    } else {
      await userEvent.click(screen.getByRole('button', { name: 'Start' }));
    }
    // then
    expect(onStart).toHaveBeenCalledExactlyOnceWith('fix tabs');
  });

  test.each(['Escape', 'Cancel'])('Escape or Cancel cancels: %s', async (how) => {
    // given
    const { onCancel, onStart } = setup();
    await userEvent.click(screen.getByRole('textbox', { name: 'Session name' }));
    // when
    if (how === 'Escape') {
      await userEvent.keyboard('{Escape}');
    } else {
      await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    }
    // then
    expect(onCancel).toHaveBeenCalledOnce();
    expect(onStart).not.toHaveBeenCalled();
  });

  test('Start shows Starting… while busy', () => {
    // given
    setup(true);
    // when
    const start = screen.getByRole('button', { name: 'Starting…' });
    // then
    expect(start).toBeDisabled();
  });
});
