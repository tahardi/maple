import type { BetaBehind } from '@shared/types/app/betaBehind';
import type { BetaMoves } from '@shared/types/app/betaMoves';
import type { BetaPhase } from '@shared/types/app/betaPhase';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useMaple } from '@renderer/store';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import { VibemodeBar } from './VibemodeBar';

type State = { phase?: BetaPhase; moves?: BetaMoves | null; behind?: BetaBehind | null };
type Api = {
  mergeMain?: () => Promise<void>;
  restartIntoBeta?: () => Promise<void>;
};

function setup({ phase = 'idle', moves = null, behind = null }: State = {}, api: Api = {}) {
  let pushPhase: (p: BetaPhase) => void = () => undefined;
  let pushMoves: (m: BetaMoves) => void = () => undefined;
  let pushBehind: (b: BetaBehind) => void = () => undefined;
  let pushFailed: (error: string) => void = () => undefined;
  const mergeMain = vi.fn(api.mergeMain ?? (() => Promise.resolve()));
  const restartIntoBeta = vi.fn(api.restartIntoBeta ?? (() => Promise.resolve()));
  fakeMaple({
    app: {
      betaPhase: vi.fn(() => Promise.resolve(phase)),
      onBetaPhase: vi.fn((cb: (p: BetaPhase) => void) => {
        pushPhase = cb;
        return () => undefined;
      }),
      betaMoves: vi.fn(() => Promise.resolve(moves)),
      onBetaMoves: vi.fn((cb: (m: BetaMoves) => void) => {
        pushMoves = cb;
        return () => undefined;
      }),
      betaBehind: vi.fn(() => Promise.resolve(behind)),
      onBetaBehind: vi.fn((cb: (b: BetaBehind) => void) => {
        pushBehind = cb;
        return () => undefined;
      }),
      mergeMain,
      restartIntoBeta,
      onBetaRestartFailed: vi.fn((cb: (error: string) => void) => {
        pushFailed = cb;
        return () => undefined;
      }),
    },
  });
  render(<VibemodeBar />);
  const wrap =
    <T,>(fn: () => (v: T) => void) =>
    (v: T) => {
      act(() => {
        fn()(v);
      });
    };
  return {
    mergeMain,
    restartIntoBeta,
    pushPhase: wrap<BetaPhase>(() => pushPhase),
    pushMoves: wrap<BetaMoves>(() => pushMoves),
    pushBehind: wrap<BetaBehind>(() => pushBehind),
    pushFailed: wrap<string>(() => pushFailed),
    request: () => {
      act(() => {
        useMaple.getState().requestMergeMain();
      });
    },
  };
}

const MERGING = 'Merging main into Vibemode. Maple restarts when it finishes.';
const mergeButton = () => screen.findByRole('button', { name: 'Merge main' });
const restart = () => screen.findByRole('button', { name: /Restart/ });
const settle = () => act(() => Promise.resolve());

describe('VibemodeBar', () => {
  beforeEach(() => {
    useMaple.setState(useMaple.getInitialState(), true);
  });

  test.each<{ moves: BetaMoves | null; behind: BetaBehind | null }>([
    { moves: null, behind: null },
    { moves: { maple: 0, dotclaude: 0 }, behind: { maple: 0, dotclaude: 0 } },
  ])('shows nothing while Vibemode matches main and has no new commits', async ({ moves, behind }) => {
    // given
    setup({ moves, behind });
    // when
    await settle();
    // then
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  test.each<{ moves?: BetaMoves; behind?: BetaBehind; text: string }>([
    { moves: { maple: 3, dotclaude: 0 }, text: 'Vibemode has 3 new Maple commits.' },
    { moves: { maple: 1, dotclaude: 2 }, text: 'Vibemode has 1 new Maple commit and 2 new dotclaude commits.' },
    { moves: { maple: 0, dotclaude: 1 }, text: 'Vibemode has 1 new dotclaude commit.' },
    { behind: { maple: 3, dotclaude: 0 }, text: 'Vibemode is 3 Maple commits behind main.' },
    { behind: { maple: 1, dotclaude: 2 }, text: 'Vibemode is 1 Maple commit and 2 dotclaude commits behind main.' },
    { behind: { maple: 0, dotclaude: 1 }, text: 'Vibemode is 1 dotclaude commit behind main.' },
  ])('names $text', async ({ moves, behind, text }) => {
    // when
    setup({ moves, behind });
    // then
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  test.each<{ phase: BetaPhase; shown: string; restartButton: 'none' | 'busy' | 'ready' }>([
    { phase: 'merging', shown: MERGING, restartButton: 'none' },
    { phase: 'restarting', shown: 'Maple is restarting into Vibemode.', restartButton: 'busy' },
    { phase: 'idle', shown: 'Vibemode has 1 new Maple commit.', restartButton: 'ready' },
  ])('shows only $shown while $phase with new commits and main ahead', async ({ phase, shown, restartButton }) => {
    // given
    setup({ phase, moves: { maple: 1, dotclaude: 0 }, behind: { maple: 2, dotclaude: 0 } });
    // when
    await screen.findByText(shown);
    // then
    expect(screen.getAllByRole('status')).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Merge main' })).not.toBeInTheDocument();
    if (restartButton === 'none') {
      expect(screen.queryByRole('button', { name: /Restart/ })).not.toBeInTheDocument();
    } else if (restartButton === 'busy') {
      expect(await restart()).toHaveTextContent('Restarting into Vibemode…');
      expect(await restart()).toBeDisabled();
    } else {
      expect(await restart()).toHaveTextContent('Restart into Vibemode');
      expect(await restart()).toBeEnabled();
    }
  });

  test('Dismiss hides the merging banner and shows what comes next', async () => {
    // given
    setup({ phase: 'merging', behind: { maple: 2, dotclaude: 0 } });
    await screen.findByText(MERGING);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    // then
    expect(await mergeButton()).toBeInTheDocument();
  });

  test.each(['button', 'status bar'])(
    'the %s starts a merge again after the merging banner is dismissed',
    async (via) => {
      // given
      const { mergeMain, request } = setup({ phase: 'merging', behind: { maple: 2, dotclaude: 0 } });
      await screen.findByText(MERGING);
      await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
      // when
      if (via === 'button') {
        await userEvent.click(await mergeButton());
      } else {
        request();
      }
      // then
      expect(mergeMain).toHaveBeenCalledOnce();
    },
  );

  test('the status bar waits again once a new merge starts after Dismiss', async () => {
    // given
    const { mergeMain, request, pushPhase } = setup({ phase: 'merging', behind: { maple: 2, dotclaude: 0 } });
    await screen.findByText(MERGING);
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    pushPhase('merging');
    // when
    request();
    // then
    expect(mergeMain).not.toHaveBeenCalled();
  });

  test('shows the restart as busy when Maple restarts on its own', async () => {
    // given
    const { pushPhase, restartIntoBeta } = setup({ moves: { maple: 1, dotclaude: 0 } });
    await screen.findByText('Vibemode has 1 new Maple commit.');
    // when
    pushPhase('restarting');
    // then
    expect(await restart()).toHaveTextContent('Restarting into Vibemode…');
    expect(await restart()).toBeDisabled();
    expect(restartIntoBeta).not.toHaveBeenCalled();
  });

  test('shows why Maple could not restart on its own', async () => {
    // given
    const { pushPhase, pushFailed } = setup({ moves: { maple: 1, dotclaude: 0 } });
    pushPhase('restarting');
    await restart();
    // when
    pushPhase('idle');
    pushFailed('building beta: syntax error');
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('building beta: syntax error');
    expect(await restart()).toBeEnabled();
  });

  test('brings back Merge main when the merge ends behind main', async () => {
    // given
    const { pushPhase } = setup({ phase: 'merging', behind: { maple: 2, dotclaude: 0 } });
    await screen.findByText(MERGING);
    // when
    pushPhase('idle');
    // then
    expect(await mergeButton()).toBeInTheDocument();
  });

  test('Merge main starts the merge and shows it is busy', async () => {
    // given
    const { mergeMain } = setup(
      { behind: { maple: 2, dotclaude: 0 } },
      { mergeMain: () => new Promise<void>(() => undefined) },
    );
    // when
    await userEvent.click(await mergeButton());
    // then
    expect(mergeMain).toHaveBeenCalledOnce();
    const busy = await screen.findByRole('button', { name: /merge/i });
    expect(busy).toHaveTextContent('Starting merge…');
    expect(busy).toBeDisabled();
  });

  test('Dismiss hides the bar', async () => {
    // given
    setup({ behind: { maple: 2, dotclaude: 0 } });
    await mergeButton();
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    // then
    expect(screen.queryByRole('button', { name: 'Merge main' })).not.toBeInTheDocument();
  });

  test('shows the bar when a later check finds beta behind main', async () => {
    // given
    const { pushBehind } = setup({ behind: { maple: 0, dotclaude: 0 } });
    await settle();
    // when
    pushBehind({ maple: 1, dotclaude: 0 });
    // then
    expect(await screen.findByText('Vibemode is 1 Maple commit behind main.')).toBeInTheDocument();
  });

  test('shows a dismissed bar again when main moves further ahead', async () => {
    // given
    const { pushBehind } = setup({ behind: { maple: 2, dotclaude: 0 } });
    await userEvent.click(await screen.findByRole('button', { name: 'Dismiss' }));
    pushBehind({ maple: 2, dotclaude: 0 });
    expect(screen.queryByRole('button', { name: 'Merge main' })).not.toBeInTheDocument();
    // when
    pushBehind({ maple: 3, dotclaude: 0 });
    // then
    expect(await screen.findByText('Vibemode is 3 Maple commits behind main.')).toBeInTheDocument();
  });

  test.each([
    { state: 'starting', pending: true },
    { state: 'running', pending: false },
  ])('the status bar does not start a second merge while one is $state', async ({ pending }) => {
    // given
    const { mergeMain, request, pushPhase } = setup(
      { behind: { maple: 2, dotclaude: 0 } },
      { mergeMain: pending ? () => new Promise<void>(() => undefined) : () => Promise.resolve() },
    );
    await userEvent.click(await mergeButton());
    if (!pending) {
      pushPhase('merging');
    }
    // when
    request();
    // then
    expect(mergeMain).toHaveBeenCalledOnce();
  });

  test('the status bar does not start a merge while Maple is restarting', async () => {
    // given
    const { mergeMain, request, pushPhase } = setup({ behind: { maple: 2, dotclaude: 0 } });
    await mergeButton();
    pushPhase('restarting');
    // when
    request();
    // then
    expect(mergeMain).not.toHaveBeenCalled();
  });

  test.each<{ phase: BetaPhase; status: string }>([
    { phase: 'idle', status: 'ready' },
    { phase: 'merging', status: 'merging' },
    { phase: 'restarting', status: 'restarting' },
  ])('tells the status bar the merge is $status while $phase', async ({ phase, status }) => {
    // given
    setup({ phase });
    // when
    await settle();
    // then
    expect(useMaple.getState().mergeMainStatus).toBe(status);
  });

  test('tells the status bar the merge is starting until it has started', async () => {
    // given
    let started: () => void = () => undefined;
    const { request } = setup(
      {},
      {
        mergeMain: () =>
          new Promise<void>((resolve) => {
            started = resolve;
          }),
      },
    );
    await settle();
    // when
    request();
    const during = useMaple.getState().mergeMainStatus;
    await act(async () => {
      started();
      await Promise.resolve();
    });
    // then
    expect(during).toBe('starting');
    await waitFor(() => {
      expect(useMaple.getState().mergeMainStatus).toBe('ready');
    });
  });

  test('tells the status bar it can merge again once the merging banner is dismissed', async () => {
    // given
    setup({ phase: 'merging' });
    await screen.findByText(MERGING);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    // then
    expect(useMaple.getState().mergeMainStatus).toBe('ready');
  });

  test('the status bar starts the merge even after Dismiss', async () => {
    // given
    const { mergeMain, request } = setup({ behind: { maple: 2, dotclaude: 0 } });
    await userEvent.click(await screen.findByRole('button', { name: 'Dismiss' }));
    // when
    request();
    // then
    expect(mergeMain).toHaveBeenCalledOnce();
  });

  test('a request made before the bar mounts starts nothing', async () => {
    // given
    useMaple.setState({ mergeMainRequests: 1 });
    // when
    const { mergeMain } = setup({ behind: { maple: 2, dotclaude: 0 } });
    await mergeButton();
    // then
    expect(mergeMain).not.toHaveBeenCalled();
  });

  test('shows why the merge could not start', async () => {
    // given
    setup(
      { behind: { maple: 2, dotclaude: 0 } },
      { mergeMain: () => Promise.reject(new Error('merging main into beta: no project is open')) },
    );
    // when
    await userEvent.click(await mergeButton());
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('merging main into beta: no project is open');
    expect(screen.getByRole('button', { name: 'Merge main' })).toBeEnabled();
  });

  test('Restart into Vibemode shows it is busy while restarting', async () => {
    // given
    const { restartIntoBeta } = setup(
      { moves: { maple: 1, dotclaude: 0 } },
      { restartIntoBeta: () => new Promise<void>(() => undefined) },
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
      { moves: { maple: 1, dotclaude: 0 } },
      { restartIntoBeta: () => Promise.reject(new Error('building beta: syntax error')) },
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
    setup({ moves: { maple: 1, dotclaude: 0 } }, { restartIntoBeta: failing });
    await userEvent.click(await restart());
    await screen.findByRole('alert');
    // when
    await userEvent.click(await restart());
    // then
    expect(failing).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
