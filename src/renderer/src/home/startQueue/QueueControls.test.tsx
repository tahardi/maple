import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import { QueueControls } from './QueueControls';

function setup(index: number, count: number) {
  const unqueue = vi.fn(() => Promise.resolve());
  const moveQueued = vi.fn(() => Promise.resolve());
  fakeMaple({ tabs: { unqueue, moveQueued } });
  render(<QueueControls cardKey="DIG-46" index={index} count={count} onError={vi.fn()} />);
  return { unqueue, moveQueued };
}

describe('QueueControls', () => {
  test('Move up and Move down call moveQueued', async () => {
    // given
    const { moveQueued } = setup(1, 3);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Move DIG-46 up' }));
    await userEvent.click(screen.getByRole('button', { name: 'Move DIG-46 down' }));
    // then
    expect(moveQueued.mock.calls).toEqual([
      ['DIG-46', 0],
      ['DIG-46', 2],
    ]);
  });

  test.each([
    { name: 'the first cannot move up', index: 0, disabled: 'up', enabled: 'down' },
    { name: 'the last cannot move down', index: 1, disabled: 'down', enabled: 'up' },
  ])('$name', ({ index, disabled, enabled }) => {
    // given
    // when
    setup(index, 2);
    // then
    expect(screen.getByRole('button', { name: `Move DIG-46 ${disabled}` })).toBeDisabled();
    expect(screen.getByRole('button', { name: `Move DIG-46 ${enabled}` })).toBeEnabled();
  });

  test('Remove calls unqueue', async () => {
    // given
    const { unqueue } = setup(0, 1);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Remove DIG-46 from the queue' }));
    // then
    expect(unqueue).toHaveBeenCalledWith('DIG-46');
  });

  test.each([
    { name: 'Move DIG-46 up', outcome: 'succeeds' },
    { name: 'Move DIG-46 down', outcome: 'fails' },
    { name: 'Remove DIG-46 from the queue', outcome: 'fails' },
  ])('every button works again after $name $outcome', async ({ name, outcome }) => {
    // given
    const settle = () => (outcome === 'succeeds' ? Promise.resolve() : Promise.reject(new Error('moving card: boom')));
    fakeMaple({ tabs: { unqueue: vi.fn(settle), moveQueued: vi.fn(settle) } });
    const onError = vi.fn();
    render(<QueueControls cardKey="DIG-46" index={1} count={3} onError={onError} />);
    // when
    await userEvent.click(screen.getByRole('button', { name }));
    // then
    expect(screen.getByRole('button', { name: 'Move DIG-46 up' })).toHaveTextContent('↑');
    expect(screen.getByRole('button', { name: 'Move DIG-46 down' })).toHaveTextContent('↓');
    expect(screen.getByRole('button', { name: 'Remove DIG-46 from the queue' })).toHaveTextContent('×');
    for (const button of screen.getAllByRole('button')) {
      expect(button).toBeEnabled();
    }
    expect(onError.mock.calls).toEqual(outcome === 'fails' ? [[null], ['moving card: boom']] : [[null]]);
  });

  test.each([
    { name: 'Move DIG-46 up', others: ['Move DIG-46 down', 'Remove DIG-46 from the queue'] },
    { name: 'Move DIG-46 down', others: ['Move DIG-46 up', 'Remove DIG-46 from the queue'] },
    { name: 'Remove DIG-46 from the queue', others: ['Move DIG-46 up', 'Move DIG-46 down'] },
  ])('$name shows busy and blocks the others while its call runs', async ({ name, others }) => {
    // given
    const pending = () => new Promise<void>(() => undefined);
    fakeMaple({ tabs: { unqueue: vi.fn(pending), moveQueued: vi.fn(pending) } });
    const onError = vi.fn();
    render(<QueueControls cardKey="DIG-46" index={1} count={3} onError={onError} />);
    // when
    await userEvent.click(screen.getByRole('button', { name }));
    // then
    const button = screen.getByRole('button', { name });
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toHaveAttribute('data-variant', 'ghost');
    expect(button).toHaveTextContent('…');
    for (const other of others) {
      expect(screen.getByRole('button', { name: other })).toBeDisabled();
    }
  });

  test('a retry that works clears the earlier error', async () => {
    // given
    const moveQueued = vi.fn().mockRejectedValueOnce(new Error('moving card: boom')).mockResolvedValueOnce(undefined);
    fakeMaple({ tabs: { unqueue: vi.fn(), moveQueued } });
    const onError = vi.fn();
    render(<QueueControls cardKey="DIG-46" index={1} count={3} onError={onError} />);
    await userEvent.click(screen.getByRole('button', { name: 'Move DIG-46 up' }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Move DIG-46 up' }));
    // then
    expect(onError).toHaveBeenLastCalledWith(null);
  });
});
