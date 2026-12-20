import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeMaple } from '../../testing/fakeMaple';
import type { XenaFile } from '@shared/types/xena/xenaFile';
import type { XenaSettings } from '@shared/types/xena/xenaSettings';
import { SettingsDialog } from './SettingsDialog';

const raw = {
  worktreesDir: '~/wts',
  vaultDir: '~/vault',
  maxWorking: 8,
  notifications: true,
  projects: [{ name: 'Maple' }],
  transcribers: [{ name: 'tiny', kind: 'whisper-cli', command: 'whisper-cli', model: '/m/tiny.bin' }],
};

const anchorholdRaw = {
  db: '~/.local/state/anchorhold/index.db',
  vaults: [{ name: 'personal', path: '~/notes', shared: false, recall: true }],
  index: { exclude: ['.git'] },
  search: { default_limit: 8 },
  recall: { enabled: true, min_similarity: 0.45, notice: true, agents: true },
};

const xenaSettings: XenaSettings = {
  error: null,
  files: {
    audit: { exists: true, settings: { version: 1, vault: '/v', check_timeout_seconds: 120 }, error: null },
    backup: { exists: false, settings: null, error: 'loading backup config: no such file' },
    'github-app': { exists: true, settings: null, error: 'loading github app config: app_id is required' },
  },
};

type Saved = { error: string | null; reindex: boolean };

function setup(result: string | null = null, saved: Saved = { error: null, reindex: false }) {
  const save = vi.fn<(next: Record<string, unknown>) => Promise<string | null>>(() => Promise.resolve(result));
  const saveAnchorhold = vi.fn<(next: Record<string, unknown>) => Promise<Saved>>(() => Promise.resolve(saved));
  const saveXena = vi.fn<(file: XenaFile, next: Record<string, unknown>) => Promise<string | null>>(() =>
    Promise.resolve(null),
  );
  const run = vi.fn(() => Promise.resolve({ error: null, output: ['vm already running'] }));
  fakeMaple({
    config: {
      raw: vi.fn(() => Promise.resolve({ raw, error: null })),
      save,
      anchorhold: vi.fn(() => Promise.resolve({ raw: anchorholdRaw, error: null })),
      saveAnchorhold,
    },
    xena: { settings: vi.fn(() => Promise.resolve(xenaSettings)), saveSettings: saveXena, run },
  });
  const onClose = vi.fn();
  render(<SettingsDialog onClose={onClose} />);
  return { save, saveAnchorhold, saveXena, run, onClose };
}

async function goTo(section: string) {
  const nav = await screen.findByRole('navigation', { name: 'Settings sections' });
  await userEvent.click(await within(nav).findByRole('button', { name: section }));
}

async function changeSearchLimit(to: string) {
  await goTo('Anchorhold index and search');
  const limit = await screen.findByLabelText('Results per search');
  await userEvent.clear(limit);
  await userEvent.type(limit, to);
}

const saveButton = () => screen.getByRole('button', { name: 'Save and reload' });

describe('SettingsDialog', () => {
  test('saves edited values and keeps keys it does not show', async () => {
    // given
    const { save, onClose } = setup();
    await goTo('Starting cards');
    const max = await screen.findByLabelText('Most cards working at once');
    // when
    await userEvent.clear(max);
    await userEvent.type(max, '3');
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
    await goTo('Card buttons');
    const button = await screen.findByRole('group', { name: 'Address review' });
    // then
    expect(within(button).getByLabelText('Prompt')).toHaveValue('/card {key}');
    expect(screen.getByRole('group', { name: 'Merge main' })).toBeInTheDocument();
  });

  test('edits, adds and removes transcribers', async () => {
    // given
    const { save } = setup();
    await goTo('Dictation');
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
    await goTo('Dictation');
    const dictation = screen.getAllByText('Asks for your password');
    await goTo('VM connection');
    const vm = screen.getAllByText('Asks for your password');
    // then
    expect([dictation.length, vm.length]).toEqual([1, 1]);
  });

  test('shows the save error and stays open', async () => {
    // given
    const { onClose } = setup('authorizing settings change: not authorized');
    await goTo('Starting cards');
    await userEvent.type(await screen.findByLabelText('Most cards working at once'), '0');
    // when
    await userEvent.click(saveButton());
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('authorizing settings change: not authorized');
    expect(onClose).not.toHaveBeenCalled();
  });

  test('saves only Anchorhold when only its settings changed', async () => {
    // given
    const { save, saveAnchorhold, onClose } = setup();
    await changeSearchLimit('3');
    // when
    await userEvent.click(saveButton());
    // then
    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
    expect(save).not.toHaveBeenCalled();
    expect(saveAnchorhold).toHaveBeenCalledWith({ ...anchorholdRaw, search: { default_limit: 3 } });
  });

  test('stays open and says Anchorhold is re-indexing when the save needs it', async () => {
    // given
    const { onClose } = setup(null, { error: null, reindex: true });
    await changeSearchLimit('3');
    // when
    await userEvent.click(saveButton());
    // then
    expect(await screen.findByText(/Anchorhold is re-indexing in the background/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  test('adds a vault that is private and recalled by default', async () => {
    // given
    const { saveAnchorhold } = setup();
    await goTo('Anchorhold vaults');
    await screen.findByRole('group', { name: 'personal' });
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Add vault' }));
    const added = screen.getByRole('group', { name: 'New vault 2' });
    await userEvent.type(within(added).getByLabelText('Name'), 'work');
    await userEvent.type(within(added).getByRole('combobox'), '~/work');
    await userEvent.click(saveButton());
    // then
    await waitFor(() => {
      expect(saveAnchorhold).toHaveBeenCalled();
    });
    expect(saveAnchorhold.mock.calls[0]?.[0].vaults).toEqual([
      ...anchorholdRaw.vaults,
      { shared: false, recall: true, name: 'work', path: '~/work' },
    ]);
  });

  test('shows why Anchorhold settings could not be read', async () => {
    // given
    fakeMaple({
      config: {
        raw: vi.fn(() => Promise.resolve({ raw, error: null })),
        anchorhold: vi.fn(() => Promise.resolve({ raw: null, error: 'reading Anchorhold settings: boom' })),
      },
    });
    // when
    render(<SettingsDialog onClose={vi.fn()} />);
    await goTo('Anchorhold');
    // then
    expect(await screen.findByText('reading Anchorhold settings: boom')).toBeInTheDocument();
  });

  test('shows only the section picked in the side panel', async () => {
    // given
    setup();
    const nav = await screen.findByRole('navigation', { name: 'Settings sections' });
    expect(await screen.findByRole('heading', { name: 'General' })).toBeInTheDocument();
    // when
    await userEvent.click(await within(nav).findByRole('button', { name: 'Anchorhold recall' }));
    // then
    expect(screen.getByRole('heading', { name: /Anchorhold recall/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'General' })).not.toBeInTheDocument();
    expect(within(nav).getByRole('button', { name: 'Anchorhold recall' })).toHaveAttribute('aria-current', 'true');
  });
  test('saves only the Xena file that changed', async () => {
    // given
    const { save, saveXena, onClose } = setup();
    await goTo('Xena audit');
    const timeout = await screen.findByLabelText('Seconds each check may take');
    // when
    await userEvent.clear(timeout);
    await userEvent.type(timeout, '90');
    await userEvent.click(saveButton());
    // then
    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
    expect(saveXena).toHaveBeenCalledTimes(1);
    expect(saveXena).toHaveBeenCalledWith('audit', { version: 1, vault: '/v', check_timeout_seconds: 90 });
    expect(save).not.toHaveBeenCalled();
  });

  test('offers to create a missing Xena file and shows why another could not be read', async () => {
    // given
    setup();
    // when
    await goTo('Xena backup');
    // then
    expect(await screen.findByText('No settings file yet. Saving creates it.')).toBeInTheDocument();
    await goTo('Xena GitHub App');
    expect(await screen.findByRole('alert')).toHaveTextContent('app_id is required');
    expect(screen.queryByLabelText('App ID')).not.toBeInTheDocument();
  });

  test('runs a VM command and shows its output', async () => {
    // given
    const { run } = setup();
    await goTo('Xena VM');
    // when
    await userEvent.click(await screen.findByRole('button', { name: 'Send Maple settings to the VM' }));
    // then
    expect(run).toHaveBeenCalledWith('up');
    expect(await screen.findByText('vm already running')).toBeInTheDocument();
  });

  test('hides the Xena sections when Xena is not installed', async () => {
    // given
    fakeMaple({
      xena: { settings: vi.fn(() => Promise.resolve({ files: {}, error: 'reading Xena settings: missing' })) },
    });
    render(<SettingsDialog onClose={vi.fn()} />);
    // when
    const nav = await screen.findByRole('navigation', { name: 'Settings sections' });
    await within(nav).findByRole('button', { name: 'General' });
    // then
    expect(within(nav).queryByRole('button', { name: 'Xena VM' })).not.toBeInTheDocument();
  });
  test('shows the VM setup read only with when each change applies', async () => {
    // given
    setup();
    window.maple.xena.guardrails = vi.fn(() =>
      Promise.resolve({
        vm: { cpus: 8, repos: ['tahardi/maple', 'tahardi/xena'] },
        hosts: ['github.com'],
        tokenHosts: [],
        alwaysHosts: ['motd.ubuntu.com (port 443)'],
        errors: [],
      }),
    );
    // when
    await goTo('Xena VM setup');
    // then
    const cpus = await screen.findByRole('row', { name: /CPUs/ });
    expect(cpus).toHaveTextContent('8');
    expect(cpus).toHaveTextContent('Needs a rebuild');
    expect(screen.getByRole('row', { name: /Repos cloned/ })).toHaveTextContent('tahardi/maple, tahardi/xena');
    expect(screen.getByText('motd.ubuntu.com (port 443)')).toBeInTheDocument();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  test('restarts idle sessions and says how many are still busy', async () => {
    // given
    setup();
    window.maple.xena.restartSessions = vi.fn(() => Promise.resolve({ restarted: 3, busy: 1 }));
    await goTo('Xena VM');
    // when
    await userEvent.click(await screen.findByRole('button', { name: 'Restart idle sessions' }));
    // then
    expect(await screen.findByText(/Restarted 3 sessions. 1 session still working/)).toBeInTheDocument();
  });
});
