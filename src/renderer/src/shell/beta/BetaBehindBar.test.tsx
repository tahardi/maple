import type { BetaBehind } from '@shared/types/app/betaBehind';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import { BetaBehindBar } from './BetaBehindBar';

function setup(behind: BetaBehind | null, mergeMain = vi.fn(() => Promise.resolve())) {
  let request: () => void = () => undefined;
  let push: (b: BetaBehind) => void = () => undefined;
  const onBetaBehind = vi.fn((cb: (b: BetaBehind) => void) => {
    push = cb;
    return () => undefined;
  });
  const onMergeMainRequested = vi.fn((cb: () => void) => {
    request = cb;
    return () => undefined;
  });
  fakeMaple({
    app: { betaBehind: vi.fn(() => Promise.resolve(behind)), onBetaBehind, mergeMain, onMergeMainRequested },
  });
  render(<BetaBehindBar />);
  return {
    mergeMain,
    request: () => {
      act(() => {
        request();
      });
    },
    push: (b: BetaBehind) => {
      act(() => {
        push(b);
      });
    },
  };
}

const mergeButton = () => screen.findByRole('button', { name: 'Merge main' });

describe('BetaBehindBar', () => {
  test.each<BetaBehind | null>([null, { maple: 0, dotclaude: 0 }])(
    'shows nothing while beta is level with main',
    async (b) => {
      // given
      setup(b);
      // when
      await act(() => Promise.resolve());
      // then
      expect(screen.queryByRole('button', { name: 'Merge main' })).not.toBeInTheDocument();
    },
  );

  test.each([
    { behind: { maple: 3, dotclaude: 0 }, text: 'Vibemode is 3 Maple commits behind main.' },
    { behind: { maple: 1, dotclaude: 2 }, text: 'Vibemode is 1 Maple commit and 2 dotclaude commits behind main.' },
    { behind: { maple: 0, dotclaude: 1 }, text: 'Vibemode is 1 dotclaude commit behind main.' },
  ])('names $text', async ({ behind, text }) => {
    // when
    setup(behind);
    // then
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  test('Merge main starts the merge session and says Maple restarts when it finishes', async () => {
    // given
    const { mergeMain } = setup({ maple: 2, dotclaude: 0 });
    // when
    await userEvent.click(await mergeButton());
    // then
    expect(mergeMain).toHaveBeenCalledOnce();
    expect(
      await screen.findByText(
        'A Vibemode session is merging main into Vibemode. Maple restarts into Vibemode when it finishes.',
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Merge main' })).not.toBeInTheDocument();
  });

  test('Dismiss hides the bar', async () => {
    // given
    setup({ maple: 2, dotclaude: 0 });
    await mergeButton();
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    // then
    expect(screen.queryByRole('button', { name: 'Merge main' })).not.toBeInTheDocument();
  });

  test('shows the bar when a later check finds beta behind main', async () => {
    // given
    const { push } = setup({ maple: 0, dotclaude: 0 });
    await act(() => Promise.resolve());
    // when
    push({ maple: 1, dotclaude: 0 });
    // then
    expect(await screen.findByText('Vibemode is 1 Maple commit behind main.')).toBeInTheDocument();
  });

  test('shows a dismissed bar again when main moves further ahead', async () => {
    // given
    const { push } = setup({ maple: 2, dotclaude: 0 });
    await userEvent.click(await screen.findByRole('button', { name: 'Dismiss' }));
    push({ maple: 2, dotclaude: 0 });
    expect(screen.queryByRole('button', { name: 'Merge main' })).not.toBeInTheDocument();
    // when
    push({ maple: 3, dotclaude: 0 });
    // then
    expect(await screen.findByText('Vibemode is 3 Maple commits behind main.')).toBeInTheDocument();
  });

  test.each([
    { state: 'starting', mergeMain: () => vi.fn(() => new Promise<void>(() => undefined)) },
    { state: 'running', mergeMain: () => vi.fn(() => Promise.resolve()) },
  ])('the menu does not start a second merge while one is $state', async ({ mergeMain }) => {
    // given
    const { mergeMain: merge, request } = setup({ maple: 2, dotclaude: 0 }, mergeMain());
    await userEvent.click(await mergeButton());
    // when
    request();
    // then
    expect(merge).toHaveBeenCalledOnce();
  });

  test('the menu starts the merge even after Dismiss', async () => {
    // given
    const { mergeMain, request } = setup({ maple: 2, dotclaude: 0 });
    await userEvent.click(await screen.findByRole('button', { name: 'Dismiss' }));
    // when
    request();
    // then
    expect(mergeMain).toHaveBeenCalledOnce();
    expect(
      await screen.findByText(
        'A Vibemode session is merging main into Vibemode. Maple restarts into Vibemode when it finishes.',
      ),
    ).toBeInTheDocument();
  });

  test('shows why the merge could not start', async () => {
    // given
    setup(
      { maple: 2, dotclaude: 0 },
      vi.fn(() => Promise.reject(new Error('merging main into beta: no project is open'))),
    );
    // when
    await userEvent.click(await mergeButton());
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('merging main into beta: no project is open');
    expect(screen.getByRole('button', { name: 'Merge main' })).toBeEnabled();
  });
});
