import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeMaple } from '../testing/fakeMaple';
import { SessionEnded } from './SessionEnded';

describe('SessionEnded', () => {
  test.each([
    { exitCode: 2, text: 'Session ended (exit code 2)' },
    { exitCode: 0, text: 'Session ended (exit code 0)' },
    { exitCode: null, text: 'Session ended (exit code unknown)' },
    { exitCode: 255, text: 'Lost the VM link' },
  ])('exit code $exitCode shows "$text"', ({ exitCode, text }) => {
    // given
    fakeMaple();
    // when
    render(<SessionEnded tabId="t1" exitCode={exitCode} resumeFailed={false} />);
    // then
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  test('a lost ssh link says the VM link was lost', () => {
    // given
    fakeMaple();
    // when
    render(<SessionEnded tabId="t1" exitCode={255} resumeFailed={false} />);
    // then
    expect(screen.getByText('Lost the VM link')).toBeInTheDocument();
    expect(screen.queryByText(/exit code/)).toBeNull();
    expect(screen.getByRole('button', { name: 'Resume' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start fresh' })).toBeInTheDocument();
  });

  test('a failed resume shows "Resume failed (exit code 1)"', () => {
    // given
    fakeMaple();
    // when
    render(<SessionEnded tabId="t1" exitCode={1} resumeFailed />);
    // then
    expect(screen.getByText('Resume failed (exit code 1)')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Start fresh' })).toBeInTheDocument();
  });

  test.each([
    { button: 'Resume', called: 'resume' },
    { button: 'Start fresh', called: 'startFresh' },
  ] as const)('$button calls tabs.$called with the tab id', async ({ button, called }) => {
    // given
    const calls = { resume: vi.fn(() => Promise.resolve()), startFresh: vi.fn(() => Promise.resolve()) };
    fakeMaple({ tabs: calls });
    render(<SessionEnded tabId="t1" exitCode={0} resumeFailed={false} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: button }));
    // then
    expect(calls[called]).toHaveBeenCalledWith('t1');
    expect(calls[called === 'resume' ? 'startFresh' : 'resume']).not.toHaveBeenCalled();
  });

  test('Resume is the primary button', () => {
    // given
    fakeMaple();
    // when
    render(<SessionEnded tabId="t1" exitCode={0} resumeFailed={false} />);
    // then
    expect(screen.getByRole('button', { name: 'Resume' })).toHaveAttribute('data-variant', 'primary');
    expect(screen.getByRole('button', { name: 'Start fresh' })).not.toHaveAttribute('data-variant');
  });

  test.each([
    { label: 'Resume', busyLabel: 'Resuming…', other: 'Start fresh' },
    { label: 'Start fresh', busyLabel: 'Starting…', other: 'Resume' },
  ] as const)('$label reads $busyLabel and disables both buttons until it settles', async (row) => {
    // given
    let finish: () => void = () => undefined;
    const pending = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    fakeMaple({ tabs: { resume: pending, startFresh: pending } });
    render(<SessionEnded tabId="t1" exitCode={0} resumeFailed={false} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: row.label }));
    // then
    expect(screen.getByRole('button', { name: row.busyLabel })).toBeDisabled();
    expect(screen.getByRole('button', { name: row.other })).toBeDisabled();
    // when
    await act(async () => {
      finish();
      await Promise.resolve();
    });
    // then
    expect(screen.getByRole('button', { name: row.label })).toBeEnabled();
    expect(screen.getByRole('button', { name: row.other })).toBeEnabled();
  });

  test.each(['Resume', 'Start fresh'])('a failed %s enables both buttons again', async (label) => {
    // given
    const failing = vi.fn(() => Promise.reject(new Error('resuming session: no transcript')));
    fakeMaple({ tabs: { resume: failing, startFresh: failing } });
    render(<SessionEnded tabId="t1" exitCode={0} resumeFailed={false} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: label }));
    // then
    await vi.waitFor(() => {
      expect(screen.getByRole('button', { name: 'Resume' })).toBeEnabled();
    });
    expect(screen.getByRole('button', { name: 'Start fresh' })).toBeEnabled();
  });

  test.each([
    { label: 'Resume', next: 'Resume' },
    { label: 'Start fresh', next: 'Start fresh' },
    { label: 'Resume', next: 'Start fresh' },
    { label: 'Start fresh', next: 'Resume' },
  ])('a failed $label shows its error until $next is clicked', async ({ label, next }) => {
    // given
    const request = vi
      .fn<() => Promise<void>>()
      .mockRejectedValueOnce(
        new Error(
          "Error invoking remote method 'tabs:resume': Error: starting session: reading vaults: anchorhold is not installed or not on Maple's PATH",
        ),
      )
      .mockResolvedValue(undefined);
    fakeMaple({ tabs: { resume: request, startFresh: request } });
    render(<SessionEnded tabId="t1" exitCode={0} resumeFailed={false} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: label }));
    // then
    await vi.waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(
        "starting session: reading vaults: anchorhold is not installed or not on Maple's PATH",
      );
    });
    // when
    await userEvent.click(screen.getByRole('button', { name: next }));
    // then
    await vi.waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });
});
