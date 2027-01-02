import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useMaple } from '@renderer/store';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import type { XenaActionResult } from '@shared/types/xena/xenaActionResult';
import type { XenaRelease } from '@shared/types/xena/xenaRelease';
import { XENA_RELEASE_MS, XenaUpdateBar } from './XenaUpdateBar';

const current: XenaRelease = { installed: 'v0.5.64', latest: 'v0.5.64', updateAvailable: false, error: null };
const newer: XenaRelease = { ...current, latest: 'v0.6.0', updateAvailable: true };
const UPDATE = 'update in place with make vm-update: dotclaude';

function poll(detail: string, ok = false) {
  act(() => {
    useMaple.setState({ xenaStatus: { red: !ok, reasons: [], checkedAt: '', vmRecipe: { ok, detail } } });
  });
}

function setup(detail: string | null, release: XenaRelease = current, error: string | null = null) {
  const run = vi.fn<() => Promise<XenaActionResult>>(() => Promise.resolve({ error, output: [] }));
  const check = vi.fn(() => Promise.resolve({ check: null, error: null }));
  const askRelease = vi.fn(() => Promise.resolve(release));
  fakeMaple({ xena: { check, release: askRelease, run } });
  if (detail !== null) {
    poll(detail, detail === 'up to date');
  }
  render(<XenaUpdateBar />);
  return { run, check, askRelease };
}

const updateButton = () => screen.getByRole('button', { name: 'Update VM' });
const outOfDate = () => screen.queryByText(/Xena VM needs an update/);

describe('XenaUpdateBar', () => {
  beforeEach(() => {
    useMaple.setState({ xenaStatus: null, xenaRunning: null, xenaResult: null });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('shows nothing while the VM and Xena are up to date', async () => {
    // given
    setup('up to date');
    // when
    await act(() => Promise.resolve());
    // then
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  test('updates an out-of-date VM in one click', async () => {
    // given
    const { run } = setup(UPDATE);
    expect(outOfDate()).toHaveTextContent('The Xena VM needs an update for dotclaude.');
    // when
    await userEvent.click(updateButton());
    // then
    expect(run).toHaveBeenCalledExactlyOnceWith('update');
    expect(await screen.findByText(/Xena VM updated/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Restart idle sessions' })).toBeInTheDocument();
    expect(outOfDate()).not.toBeInTheDocument();
  });

  test('shows why the update failed', async () => {
    // given
    setup(UPDATE, current, 'updating the Xena VM: vm is not running');
    // when
    await userEvent.click(updateButton());
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('updating the Xena VM: vm is not running');
    expect(updateButton()).toBeEnabled();
  });

  test('shows why the update could not be asked for', async () => {
    // given
    const { run } = setup(UPDATE);
    run.mockRejectedValue(new Error('invoking xena:run: gone'));
    // when
    await userEvent.click(updateButton());
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('invoking xena:run: gone');
  });

  test('stays busy when a poll fails while the update runs', async () => {
    // given
    const { run } = setup(UPDATE);
    run.mockReturnValue(new Promise<never>(() => undefined));
    await userEvent.click(updateButton());
    // when
    poll('timed out');
    poll(UPDATE);
    // then
    expect(screen.getByRole('button', { name: 'Updating the VM; approve the password prompt…' })).toBeDisabled();
  });

  test('gives the command for a rebuild instead of a button', () => {
    // when
    setup('rebuild: disk');
    // then
    const notice = screen.getByText(/Xena VM needs a rebuild: rebuild: disk/);
    expect(notice).toHaveTextContent('make vm-rebuild');
    expect(screen.queryByRole('button', { name: 'Update VM' })).not.toBeInTheDocument();
  });

  test('says when a newer Xena release is out', async () => {
    // given
    setup(null, newer);
    // when
    const notice = await screen.findByText(/Xena v0.6.0 is out; this computer has v0.5.64/);
    // then
    expect(notice).toHaveTextContent('make install');
  });

  test('keeps a dismissed release hidden at the next check fifteen minutes later', async () => {
    // given
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { askRelease } = setup(null, newer);
    await userEvent.click(await screen.findByRole('button', { name: 'Dismiss' }));
    // when
    await act(() => vi.advanceTimersByTimeAsync(XENA_RELEASE_MS));
    // then
    expect(askRelease).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/is out/)).not.toBeInTheDocument();
  });

  test('shows a later release after an earlier one was dismissed', async () => {
    // given
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { askRelease } = setup(null, newer);
    await userEvent.click(await screen.findByRole('button', { name: 'Dismiss' }));
    // when
    askRelease.mockResolvedValue({ ...newer, latest: 'v0.7.0' });
    await act(() => vi.advanceTimersByTimeAsync(XENA_RELEASE_MS));
    // then
    expect(screen.getByText(/Xena v0.7.0 is out/)).toBeInTheDocument();
  });

  test('keeps a dismissed notice hidden through a failed check', async () => {
    // given
    setup(UPDATE);
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    // when
    poll('timed out');
    poll(UPDATE);
    // then
    expect(outOfDate()).not.toBeInTheDocument();
  });

  test('shows a dismissed notice again when the VM falls behind again', async () => {
    // given
    setup(UPDATE);
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    // when
    poll('up to date', true);
    poll(UPDATE);
    // then
    expect(outOfDate()).toBeInTheDocument();
  });

  test.each([
    { name: 'a failed start', action: 'start' as const, error: 'running xena vm start: no touch', shown: 1 },
    { name: 'no successful start', action: 'start' as const, error: null, shown: 0 },
  ])('shows $name from Settings', ({ action, error, shown }) => {
    // given
    setup(null);
    // when
    act(() => {
      useMaple.setState({ xenaResult: { action, error, output: [] } });
    });
    // then
    expect(screen.queryAllByRole('alert')).toHaveLength(shown);
    expect(screen.queryByText(/Xena VM updated/)).not.toBeInTheDocument();
  });

  test('runs no VM check of its own', async () => {
    // given
    const { check, askRelease } = setup(UPDATE);
    // when
    await waitFor(() => {
      expect(askRelease).toHaveBeenCalledOnce();
    });
    // then
    expect(check).not.toHaveBeenCalled();
  });
});
