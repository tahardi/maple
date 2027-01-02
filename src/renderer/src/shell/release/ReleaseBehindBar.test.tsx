import type { VibeMoves } from '@shared/types/app/vibeMoves';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import { ReleaseBehindBar } from './ReleaseBehindBar';

function setup(behind: VibeMoves | null, updateRelease = vi.fn(() => Promise.resolve())) {
  let push: (b: VibeMoves) => void = () => undefined;
  const onReleaseBehind = vi.fn((cb: (b: VibeMoves) => void) => {
    push = cb;
    return () => undefined;
  });
  fakeMaple({ app: { releaseBehind: vi.fn(() => Promise.resolve(behind)), onReleaseBehind, updateRelease } });
  render(<ReleaseBehindBar />);
  return {
    updateRelease,
    push: (b: VibeMoves) => {
      act(() => {
        push(b);
      });
    },
  };
}

const updateButton = () => screen.findByRole('button', { name: 'Update and restart' });

describe('ReleaseBehindBar', () => {
  test.each<VibeMoves | null>([null, { maple: 0, dotclaude: 0 }])(
    'shows nothing while Maple is up to date',
    async (b) => {
      // given
      setup(b);
      // when
      await act(() => Promise.resolve());
      // then
      expect(screen.queryByRole('button', { name: 'Update and restart' })).not.toBeInTheDocument();
    },
  );

  test.each([
    { behind: { maple: 3, dotclaude: 0 }, text: 'Main has 3 Maple commits that this Maple is missing.' },
    {
      behind: { maple: 1, dotclaude: 2 },
      text: 'Main has 1 Maple commit and 2 dotclaude commits that this Maple is missing.',
    },
    { behind: { maple: 0, dotclaude: 1 }, text: 'Main has 1 dotclaude commit that this Maple is missing.' },
  ])('names $text', async ({ behind, text }) => {
    // when
    setup(behind);
    // then
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  test('shows the bar when a later check finds Maple behind main', async () => {
    // given
    const { push } = setup({ maple: 0, dotclaude: 0 });
    await act(() => Promise.resolve());
    // when
    push({ maple: 0, dotclaude: 2 });
    // then
    expect(await screen.findByText('Main has 2 dotclaude commits that this Maple is missing.')).toBeInTheDocument();
  });

  test('Update and restart asks Maple to update', async () => {
    // given
    const { updateRelease } = setup({ maple: 2, dotclaude: 0 });
    // when
    await userEvent.click(await updateButton());
    // then
    expect(updateRelease).toHaveBeenCalledOnce();
  });

  test('shows a dismissed bar again when main moves further ahead', async () => {
    // given
    const { push } = setup({ maple: 2, dotclaude: 0 });
    await userEvent.click(await screen.findByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByRole('button', { name: 'Update and restart' })).not.toBeInTheDocument();
    // when
    push({ maple: 3, dotclaude: 0 });
    // then
    expect(await screen.findByText('Main has 3 Maple commits that this Maple is missing.')).toBeInTheDocument();
  });

  test('shows why the update failed', async () => {
    // given
    setup(
      { maple: 2, dotclaude: 0 },
      vi.fn(() => Promise.reject(new Error('updating Maple: the checkout has uncommitted changes'))),
    );
    // when
    await userEvent.click(await updateButton());
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('updating Maple: the checkout has uncommitted changes');
    expect(screen.getByRole('button', { name: 'Update and restart' })).toBeEnabled();
  });
});
