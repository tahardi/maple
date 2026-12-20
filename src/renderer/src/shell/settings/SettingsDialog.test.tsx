import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeMaple } from '../../testing/fakeMaple';
import { SettingsDialog } from './SettingsDialog';

const raw = {
  worktreesDir: '~/wts',
  vaultDir: '~/vault',
  maxWorking: 8,
  notifications: true,
  projects: [{ name: 'Maple' }],
  transcribers: [{ name: 'tiny' }],
};

function setup(result: string | null = null) {
  const save = vi.fn<(next: Record<string, unknown>) => Promise<string | null>>(() => Promise.resolve(result));
  fakeMaple({ config: { raw: vi.fn(() => Promise.resolve({ raw, error: null })), save } });
  const onClose = vi.fn();
  render(<SettingsDialog onClose={onClose} />);
  return { save, onClose };
}

describe('SettingsDialog', () => {
  test('saves edited values and keeps keys it does not show', async () => {
    // given
    const { save, onClose } = setup();
    const max = await screen.findByLabelText(/Most cards working/);
    // when
    await userEvent.clear(max);
    await userEvent.type(max, '3');
    await userEvent.click(screen.getByRole('checkbox', { name: /Desktop notifications/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Save and reload' }));
    // then
    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
    expect(save).toHaveBeenCalledWith({ ...raw, maxWorking: 3, notifications: false });
  });

  test('drops a cleared number so the default applies', async () => {
    // given
    const { save } = setup();
    const max = await screen.findByLabelText(/Most cards working/);
    // when
    await userEvent.clear(max);
    await userEvent.click(screen.getByRole('button', { name: 'Save and reload' }));
    // then
    await waitFor(() => {
      expect(save).toHaveBeenCalled();
    });
    expect(save.mock.calls[0]?.[0]).not.toHaveProperty('maxWorking');
  });

  test('marks the settings that need authorization', async () => {
    // given
    setup();
    // when
    await screen.findByLabelText(/Most cards working/);
    // then
    expect(screen.getAllByText('Asks for your password')).toHaveLength(2);
  });

  test('shows the save error and stays open', async () => {
    // given
    const { onClose } = setup('authorizing settings change: not authorized');
    await screen.findByLabelText(/Most cards working/);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Save and reload' }));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('authorizing settings change: not authorized');
    expect(onClose).not.toHaveBeenCalled();
  });

  test('refuses a section that is not valid JSON', async () => {
    // given
    const { save } = setup();
    const projects = await screen.findByLabelText(/^Projects/);
    // when
    await userEvent.clear(projects);
    await userEvent.type(projects, 'nope');
    await userEvent.click(screen.getByRole('button', { name: 'Save and reload' }));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent(/^parsing projects: /);
    expect(save).not.toHaveBeenCalled();
  });
});
