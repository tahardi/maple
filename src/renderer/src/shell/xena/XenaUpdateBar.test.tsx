import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import type { XenaCheck } from '@shared/types/xena/xenaCheck';
import type { XenaRelease } from '@shared/types/xena/xenaRelease';
import { XenaUpdateBar } from './XenaUpdateBar';

const current: XenaRelease = { installed: 'v0.5.64', latest: 'v0.5.64', updateAvailable: false, error: null };

function setup(check: XenaCheck | null, release: XenaRelease = current, error: string | null = null) {
  const run = vi.fn(() => Promise.resolve({ error, output: [] }));
  fakeMaple({
    xena: {
      check: vi.fn(() => Promise.resolve({ check, error: null })),
      release: vi.fn(() => Promise.resolve(release)),
      run,
    },
  });
  render(<XenaUpdateBar />);
  return { run };
}

const stale: XenaCheck = {
  upToDate: false,
  needsRebuild: false,
  summary: 'update in place with make vm-update: dotclaude',
  changes: [{ part: 'dotclaude', inPlace: true }],
};

describe('XenaUpdateBar', () => {
  test('shows nothing while the VM and Xena are up to date', async () => {
    // given
    setup({ upToDate: true, needsRebuild: false, summary: 'up to date', changes: [] });
    // when
    await act(() => Promise.resolve());
    // then
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  test('updates an out-of-date VM in one click', async () => {
    // given
    const { run } = setup(stale);
    await screen.findByText(/Xena VM is out of date: dotclaude/);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Update VM' }));
    // then
    expect(run).toHaveBeenCalledWith('update');
    expect(await screen.findByText(/Xena VM updated/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Restart idle sessions' })).toBeInTheDocument();
  });

  test('shows why the update failed', async () => {
    // given
    setup(stale, current, 'updating the Xena VM: vm is not running');
    // when
    await userEvent.click(await screen.findByRole('button', { name: 'Update VM' }));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('updating the Xena VM: vm is not running');
  });

  test('gives the command for a rebuild instead of a button', async () => {
    // given
    setup({ ...stale, needsRebuild: true, summary: 'rebuild: disk', changes: [{ part: 'disk', inPlace: false }] });
    // when
    const notice = await screen.findByText(/Xena VM needs a rebuild: rebuild: disk/);
    // then
    expect(notice).toHaveTextContent('make vm-rebuild');
    expect(screen.queryByRole('button', { name: 'Update VM' })).not.toBeInTheDocument();
  });

  test('says when a newer Xena release is out', async () => {
    // given
    setup(null, { ...current, latest: 'v0.6.0', updateAvailable: true });
    // when
    const notice = await screen.findByText(/Xena v0.6.0 is out; this computer has v0.5.64/);
    // then
    expect(notice).toHaveTextContent('make install');
  });
});
