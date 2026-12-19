import type { BetaMoves } from '@shared/types/app/betaMoves';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import { BetaMovedBar } from './BetaMovedBar';

function setup(moves: BetaMoves | null, restartIntoBeta = vi.fn(() => Promise.resolve())) {
  let push: (m: BetaMoves) => void = () => undefined;
  const onBetaMoves = vi.fn((cb: (m: BetaMoves) => void) => {
    push = cb;
    return () => undefined;
  });
  fakeMaple({ app: { betaMoves: vi.fn(() => Promise.resolve(moves)), onBetaMoves, restartIntoBeta } });
  render(<BetaMovedBar />);
  return {
    push: (m: BetaMoves) => {
      act(() => {
        push(m);
      });
    },
    restartIntoBeta,
  };
}

const restart = () => screen.findByRole('button', { name: /Restart/ });

describe('BetaMovedBar', () => {
  test.each<BetaMoves | null>([null, { maple: 0, dotclaude: 0 }])(
    'shows nothing while beta has not moved',
    async (m) => {
      // given
      setup(m);
      // when
      await act(() => Promise.resolve());
      // then
      expect(screen.queryByRole('button', { name: 'Restart into Vibemode' })).not.toBeInTheDocument();
    },
  );

  test.each([
    { moves: { maple: 3, dotclaude: 0 }, text: 'Vibemode has 3 new Maple commits.' },
    { moves: { maple: 1, dotclaude: 2 }, text: 'Vibemode has 1 new Maple commit and 2 new dotclaude commits.' },
    { moves: { maple: 0, dotclaude: 1 }, text: 'Vibemode has 1 new dotclaude commit.' },
  ])('names $text', async ({ moves, text }) => {
    // when
    setup(moves);
    // then
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  test('updates when the main process reports new counts', async () => {
    // given
    const { push } = setup(null);
    await act(() => Promise.resolve());
    // when
    push({ maple: 2, dotclaude: 0 });
    // then
    expect(await screen.findByText('Vibemode has 2 new Maple commits.')).toBeInTheDocument();
  });

  test('Restart into Vibemode shows it is busy while restarting', async () => {
    // given
    const { restartIntoBeta } = setup(
      { maple: 1, dotclaude: 0 },
      vi.fn(() => new Promise<void>(() => undefined)),
    );
    // when
    await userEvent.click(await restart());
    // then
    expect(restartIntoBeta).toHaveBeenCalledOnce();
    expect(await restart()).toHaveTextContent('Restarting into Vibemode…');
    expect(await restart()).toBeDisabled();
  });

  test('a failed restart shows the error and frees the button', async () => {
    // given
    setup(
      { maple: 1, dotclaude: 0 },
      vi.fn(() => Promise.reject(new Error('building beta: syntax error'))),
    );
    // when
    await userEvent.click(await restart());
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('building beta: syntax error');
    expect(await restart()).toBeEnabled();
  });

  test('Taylor can try again after a failed restart', async () => {
    // given
    const failing = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(new Error('building beta: syntax error'))
      .mockResolvedValue(undefined);
    setup({ maple: 1, dotclaude: 0 }, failing);
    await userEvent.click(await restart());
    await screen.findByRole('alert');
    // when
    await userEvent.click(await restart());
    // then
    expect(failing).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
