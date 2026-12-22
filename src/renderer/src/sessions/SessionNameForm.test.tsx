import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SessionNameForm } from './SessionNameForm';
import styles from './SessionNameForm.module.css';
import css from './SessionNameForm.module.css?raw';

function setup(busy = false, prefix: string | null = 'Vibe:') {
  const onStart = vi.fn();
  const onCancel = vi.fn();
  render(<SessionNameForm prefix={prefix} busy={busy} onStart={onStart} onCancel={onCancel} />);
  return { onStart, onCancel };
}

describe('SessionNameForm', () => {
  test('shows the fixed Vibe: prefix before the name box', () => {
    // given
    setup();
    // when
    const prefix = screen.getByText('Vibe:');
    // then
    expect(screen.getByText('Name the new session')).toBeInTheDocument();
    expect(prefix.compareDocumentPosition(screen.getByRole('textbox', { name: 'Session name' }))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
    expect(screen.getByRole('textbox', { name: 'Session name' })).toHaveAttribute('maxLength', '60');
  });

  test('shows no prefix when the list has none', () => {
    // given
    setup(false, null);
    // when
    const prefix = screen.queryByText('Vibe:');
    // then
    expect(prefix).not.toBeInTheDocument();
  });

  test('Start is greyed out with no text beside it, and the box says to type a name', () => {
    // given
    // when
    setup();
    // then
    const start = screen.getByRole('button', { name: 'Start' });
    expect(start).toBeDisabled();
    expect(start).not.toHaveAccessibleDescription();
    expect(screen.queryByText('Give it a name')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Session name' })).toHaveAttribute('placeholder', 'Type a name first');
  });

  test('typing a name turns Start on', async () => {
    // given
    setup();
    // when
    await userEvent.type(screen.getByRole('textbox', { name: 'Session name' }), 'x');
    // then
    expect(screen.getByRole('button', { name: 'Start' })).toBeEnabled();
  });

  test('Cancel and Start are the same size', () => {
    // given
    const rule = /\.actions > button \{[^}]*\}/.exec(css)?.[0] ?? '';
    // when
    const grows = /flex: 1( 1 0)?;/.test(rule);
    // then
    expect(grows).toBe(true);
  });

  test('Cancel and Start sit in their own row below the name box, Cancel first', () => {
    // given
    setup();
    // when
    const row = screen.getByRole('button', { name: 'Start' }).parentElement;
    // then
    expect(row).toHaveClass(styles.actions);
    expect(row).toContainElement(screen.getByRole('button', { name: 'Cancel' }));
    expect(row).not.toContainElement(screen.getByRole('textbox', { name: 'Session name' }));
    expect([...(row?.querySelectorAll('button') ?? [])].map((b) => b.textContent)).toEqual(['Cancel', 'Start']);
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
