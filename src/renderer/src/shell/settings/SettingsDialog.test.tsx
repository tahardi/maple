import { render, screen, waitFor, within } from '@testing-library/react';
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

function setup(result: string | null = null) {
  const save = vi.fn<(next: Record<string, unknown>) => Promise<string | null>>(() => Promise.resolve(result));
  fakeMaple({ config: { raw: vi.fn(() => Promise.resolve({ raw, error: null })), save } });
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

  test('marks a setting that applies after restart', async () => {
    // given
    setup();
    // when
    const folder = await screen.findByLabelText('Worktrees folder');
    // then
    expect(folder).toHaveAccessibleDescription('Applies after restart');
  });
});
