import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeMaple } from '../../testing/fakeMaple';
import { SettingsDialog } from './SettingsDialog';

const raw = {
  worktreesDir: '~/wts',
  maxWorking: 8,
  notifications: true,
  projects: [{ name: 'Maple' }],
  transcribers: [{ name: 'tiny', kind: 'whisper-cli', command: 'whisper-cli', model: '/m/tiny.bin' }],
};

function setup(result: string | null = null, config: Record<string, unknown> = raw) {
  const save = vi.fn<(next: Record<string, unknown>) => Promise<string | null>>(() => Promise.resolve(result));
  fakeMaple({ config: { raw: vi.fn(() => Promise.resolve({ raw: config, error: null })), save } });
  const onClose = vi.fn();
  render(<SettingsDialog onClose={onClose} />);
  return { save, onClose };
}

async function goTo(section: string) {
  const nav = await screen.findByRole('navigation', { name: 'Settings sections' });
  await userEvent.click(within(nav).getByRole('button', { name: section }));
}

const maxWorking = () => screen.getByLabelText('Most cards working at once');
const saveButton = () => screen.getByRole('button', { name: 'Save and reload' });

describe('SettingsDialog', () => {
  test('saves edited values and keeps keys it does not show', async () => {
    // given
    const { save, onClose } = setup();
    await goTo('Starting cards');
    // when
    await userEvent.clear(maxWorking());
    await userEvent.type(maxWorking(), '3');
    await goTo('General');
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
    await goTo('Starting cards');
    // when
    await userEvent.clear(maxWorking());
    await userEvent.click(saveButton());
    // then
    await waitFor(() => {
      expect(save).toHaveBeenCalled();
    });
    expect(save.mock.calls[0]?.[0]).not.toHaveProperty('maxWorking');
  });

  test('closes without saving when nothing changed', async () => {
    // given
    const { save, onClose } = setup();
    const notifications = await screen.findByRole('checkbox', { name: 'Desktop notifications' });
    await userEvent.click(notifications);
    await userEvent.click(notifications);
    // when
    await userEvent.click(saveButton());
    // then
    expect(onClose).toHaveBeenCalledOnce();
    expect(save).not.toHaveBeenCalled();
  });

  test('closes without saving when a cleared number is typed back', async () => {
    // given
    const { save, onClose } = setup();
    await goTo('Starting cards');
    await userEvent.clear(maxWorking());
    await userEvent.type(maxWorking(), '8');
    // when
    await userEvent.click(saveButton());
    // then
    expect(onClose).toHaveBeenCalledOnce();
    expect(save).not.toHaveBeenCalled();
  });

  test('stays open and cannot be cancelled or saved again while a save is running', async () => {
    // given
    const { save, onClose } = setup();
    save.mockReturnValue(new Promise<never>(() => undefined));
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Desktop notifications' }));
    // when
    await userEvent.click(saveButton());
    await userEvent.click(screen.getByRole('button', { name: 'Saving…' }));
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    // then
    expect(save).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog')).toHaveAttribute('closedby', 'none');
    expect(screen.getByRole('button', { name: 'Cancel' })).toHaveAccessibleDescription('Wait for the save to finish');
  });

  test('shows why a save threw and lets it be tried again', async () => {
    // given
    const { save, onClose } = setup();
    save.mockRejectedValue(new Error('saving config: window closed'));
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Desktop notifications' }));
    // when
    await userEvent.click(saveButton());
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('saving config: window closed');
    expect(saveButton()).toBeEnabled();
    expect(onClose).not.toHaveBeenCalled();
  });

  test('shows the save error and stays open', async () => {
    // given
    const { onClose } = setup('saving config: maxWorking: too small');
    await goTo('Starting cards');
    await userEvent.type(maxWorking(), '0');
    // when
    await userEvent.click(saveButton());
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('saving config: maxWorking: too small');
    expect(onClose).not.toHaveBeenCalled();
  });

  test('shows why the config could not be read and can be closed', async () => {
    // given
    fakeMaple({
      config: { raw: vi.fn(() => Promise.resolve({ raw: null, error: 'reading config: expected an object' })) },
    });
    const onClose = vi.fn();
    render(<SettingsDialog onClose={onClose} />);
    // when
    await userEvent.click(await screen.findByRole('button', { name: 'Close' }));
    // then
    expect(screen.getByRole('alert')).toHaveTextContent('reading config: expected an object');
    expect(onClose).toHaveBeenCalledOnce();
  });

  test('shows only the section picked in the side panel', async () => {
    // given
    setup();
    expect(await screen.findByRole('heading', { name: 'General' })).toBeInTheDocument();
    // when
    await goTo('Storage');
    // then
    expect(screen.getByRole('heading', { name: 'Storage' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'General' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Storage' })).toHaveAttribute('aria-current', 'true');
  });

  test.each([
    { section: 'General', label: 'Worktrees folder' },
    { section: 'Storage', label: 'Days of events to keep' },
    { section: 'Storage', label: 'Largest events folder (MB)' },
    { section: 'Storage', label: 'State backups to keep' },
  ])('marks $label as applying after restart', async ({ section, label }) => {
    // given
    setup();
    // when
    await goTo(section);
    // then
    expect(screen.getByLabelText(label)).toHaveAccessibleDescription('Applies after restart');
  });

  test('shows the default card buttons when the config sets none', async () => {
    // given
    setup();
    // when
    await goTo('Card buttons');
    // then
    const review = screen.getByRole('group', { name: 'Address review' });
    expect(within(review).getByLabelText('Prompt')).toHaveValue('/card {key}');
    expect(screen.getByRole('group', { name: 'Merge main' })).toBeInTheDocument();
  });

  test('edits, adds and removes transcribers', async () => {
    // given
    const { save } = setup();
    await goTo('Dictation');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Remove tiny' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add transcriber' }));
    const added = screen.getByRole('group', { name: 'New transcriber 1' });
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

  test.each(['Dictation', 'VM connection'])('marks the settings that need authorization: %s', async (section) => {
    // given
    setup();
    // when
    await goTo(section);
    // then
    expect(screen.getAllByText('Asks for your password')).toHaveLength(1);
  });

  test('drops the VM connection when every field is cleared', async () => {
    // given
    const remote = { host: '192.0.2.5', user: 'dev', keyPath: '~/.ssh/id', knownHostsPath: '~/kh', vaultSocket: null };
    const { save } = setup(null, { ...raw, remote });
    await goTo('VM connection');
    // when
    for (const label of ['VM address', 'VM user', 'SSH key', 'Pinned host key file']) {
      await userEvent.clear(screen.getByLabelText(label));
    }
    await userEvent.click(saveButton());
    // then
    await waitFor(() => {
      expect(save).toHaveBeenCalledExactlyOnceWith(raw);
    });
  });
});
