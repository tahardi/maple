import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeMaple } from '../../testing/fakeMaple';
import { SettingsDialog } from './SettingsDialog';

const raw = {
  worktreesDir: '~/wts',
  vaultDir: '~/vault',
  maxWorking: 8,
  notifications: true,
  projects: [{ name: 'Maple' }],
  transcribers: [{ name: 'tiny', kind: 'whisper-cli', command: 'whisper-cli', model: '/m/tiny.bin' }],
};

function setup(result: string | null = null) {
  const save = vi.fn<(next: Record<string, unknown>) => Promise<string | null>>(() => Promise.resolve(result));
  fakeMaple({ config: { raw: vi.fn(() => Promise.resolve({ raw, error: null })), save } });
  const onClose = vi.fn();
  render(<SettingsDialog onClose={onClose} />);
  return { save, onClose };
}

const saveButton = () => screen.getByRole('button', { name: 'Save and reload' });

describe('SettingsDialog', () => {
  test('saves edited values and keeps keys it does not show', async () => {
    // given
    const { save, onClose } = setup();
    const max = await screen.findByLabelText('Most cards working at once');
    // when
    await userEvent.clear(max);
    await userEvent.type(max, '3');
    await userEvent.click(screen.getByRole('checkbox', { name: 'Desktop notifications' }));
    await userEvent.click(saveButton());
    // then
    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
    expect(save).toHaveBeenCalledWith({ ...raw, maxWorking: 3, notifications: false });
  });

  test('drops a cleared number so the default applies', async () => {
    // given
    const { save } = setup();
    const max = await screen.findByLabelText('Most cards working at once');
    // when
    await userEvent.clear(max);
    await userEvent.click(saveButton());
    // then
    await waitFor(() => {
      expect(save).toHaveBeenCalled();
    });
    expect(save.mock.calls[0]?.[0]).not.toHaveProperty('maxWorking');
  });

  test('shows the default card buttons when the config sets none', async () => {
    // given
    setup();
    // when
    const button = await screen.findByRole('group', { name: 'Address review' });
    // then
    expect(within(button).getByLabelText('Prompt')).toHaveValue('/card {key}');
    expect(screen.getByRole('group', { name: 'Merge main' })).toBeInTheDocument();
  });

  test('edits, adds and removes transcribers', async () => {
    // given
    const { save } = setup();
    const tiny = await screen.findByRole('group', { name: 'tiny' });
    // when
    await userEvent.click(within(tiny).getByRole('button', { name: 'Remove tiny' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add transcriber' }));
    const added = screen.getByRole('group', { name: 'whisper-cli' });
    await userEvent.type(within(added).getByLabelText('Name'), 'large');
    await userEvent.type(within(added).getByLabelText('Model file'), '/m/large.bin');
    await userEvent.click(saveButton());
    // then
    await waitFor(() => {
      expect(save).toHaveBeenCalled();
    });
    expect(save.mock.calls[0]?.[0].transcribers).toEqual([
      { kind: 'whisper-cli', name: 'large', model: '/m/large.bin' },
    ]);
  });

  test('marks the settings that need authorization', async () => {
    // given
    setup();
    // when
    await screen.findByLabelText('Most cards working at once');
    // then
    expect(screen.getAllByText('Asks for your password')).toHaveLength(2);
  });

  test('shows the save error and stays open', async () => {
    // given
    const { onClose } = setup('authorizing settings change: not authorized');
    await screen.findByLabelText('Most cards working at once');
    // when
    await userEvent.click(saveButton());
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('authorizing settings change: not authorized');
    expect(onClose).not.toHaveBeenCalled();
  });
});
