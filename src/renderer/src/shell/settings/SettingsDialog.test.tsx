import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DEFAULT_ACTIONS } from '@shared/prompts/defaultActions';
import type { AnchorholdSaved } from '@shared/types/config/anchorholdSaved';
import type { XenaActionResult } from '@shared/types/xena/xenaActionResult';
import type { XenaFile } from '@shared/types/xena/xenaFile';
import type { XenaSettings } from '@shared/types/xena/xenaSettings';
import { useMaple } from '../../store';
import { fakeMaple } from '../../testing/fakeMaple';
import { SettingsDialog } from './SettingsDialog';

const raw = {
  worktreesDir: '~/wts',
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

const remote = { host: '192.0.2.5', user: 'dev', keyPath: '~/.ssh/id', knownHostsPath: '~/kh', vaultSocket: null };

const xenaSettings: XenaSettings = {
  error: null,
  files: {
    inventory: {
      exists: true,
      settings: {
        version: 1,
        settings: { warn_days: 14, jira_project: 'XENA' },
        entries: [
          { name: 'app-key', service: 'github', expires: '2027-01-01T00:00:00Z', can_spend: false },
          { name: 'api-key', service: 'anthropic', can_spend: true },
        ],
      },
      error: null,
    },
    audit: { exists: true, settings: { version: 1, vault: '/v', check_timeout_seconds: 120 }, error: null },
    backup: { exists: false, settings: null, error: 'loading backup config: no such file' },
    'github-app': { exists: true, settings: null, error: 'loading github app config: app_id is required' },
  },
};

function setup(
  result: string | null = null,
  config: Record<string, unknown> = raw,
  inherited?: Record<string, unknown>,
  saved: AnchorholdSaved = { error: null, reindex: false },
) {
  const save = vi.fn<(next: Record<string, unknown>) => Promise<string | null>>(() => Promise.resolve(result));
  const saveAnchorhold = vi.fn<(next: Record<string, unknown>) => Promise<AnchorholdSaved>>(() =>
    Promise.resolve(saved),
  );
  const saveXena = vi.fn<(file: XenaFile, next: Record<string, unknown>) => Promise<string | null>>(() =>
    Promise.resolve(null),
  );
  const run = vi.fn<() => Promise<XenaActionResult | null>>(() =>
    Promise.resolve({ error: null, output: ['vm already stopped'] }),
  );
  const check = vi.fn(() => Promise.resolve({ check: null, error: 'checking the Xena VM: vm is off' }));
  fakeMaple({
    config: {
      raw: vi.fn(() => Promise.resolve({ raw: config, error: null, inherited })),
      save,
      anchorhold: vi.fn(() => Promise.resolve({ raw: anchorholdRaw, error: null })),
      saveAnchorhold,
    },
    xena: { settings: vi.fn(() => Promise.resolve(xenaSettings)), saveSettings: saveXena, run, check },
  });
  const onClose = vi.fn();
  render(<SettingsDialog onClose={onClose} />);
  return { save, saveAnchorhold, saveXena, run, check, onClose };
}

async function goTo(section: string) {
  const nav = await screen.findByRole('navigation', { name: 'Settings sections' });
  await userEvent.click(within(nav).getByRole('button', { name: section }));
}

async function changeSearchLimit(to: string) {
  await goTo('Anchorhold index and search');
  const limit = screen.getByLabelText('Results per search');
  await userEvent.clear(limit);
  await userEvent.type(limit, to);
}

async function changeAuditTimeout(to: string) {
  await goTo('Xena audit');
  const timeout = screen.getByLabelText('Seconds each check may take');
  await userEvent.clear(timeout);
  await userEvent.type(timeout, to);
}

async function clearRemote() {
  for (const label of ['VM address', 'VM user', 'SSH key', 'Pinned host key file']) {
    await userEvent.clear(screen.getByLabelText(label));
  }
}

const maxWorking = () => screen.getByLabelText('Most cards working at once');
const saveButton = () => screen.getByRole('button', { name: 'Save and reload' });

describe('SettingsDialog', () => {
  beforeEach(() => {
    useMaple.setState({ xenaStatus: null, xenaRunning: null, xenaResult: null });
  });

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
    { section: 'General', label: 'Worktrees folder', note: 'Required. Applies after restart' },
    { section: 'Storage', label: 'Days of events to keep', note: 'Applies after restart' },
    { section: 'Storage', label: 'Largest events folder (MB)', note: 'Applies after restart' },
    { section: 'Storage', label: 'State backups to keep', note: 'Applies after restart' },
  ])('marks $label as applying after restart', async ({ section, label, note }) => {
    // given
    setup();
    // when
    await goTo(section);
    // then
    expect(screen.getByLabelText(label)).toHaveAccessibleDescription(note);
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
    expect(screen.getAllByText('Asks for your password and a YubiKey touch')).toHaveLength(1);
  });

  test('drops the VM connection when every field is cleared', async () => {
    // given
    const { save } = setup(null, { ...raw, remote });
    await goTo('VM connection');
    // when
    await clearRemote();
    await userEvent.click(saveButton());
    // then
    await waitFor(() => {
      expect(save).toHaveBeenCalledExactlyOnceWith(raw);
    });
  });

  test('keeps the other default buttons when one is edited', async () => {
    // given
    const { save } = setup();
    await goTo('Card buttons');
    const review = screen.getByRole('group', { name: 'Address review' });
    // when
    await userEvent.type(within(review).getByLabelText('Button label'), '!');
    await userEvent.click(saveButton());
    // then
    await waitFor(() => {
      expect(save).toHaveBeenCalled();
    });
    expect(save.mock.calls[0]?.[0].actions).toEqual([
      { label: 'Address review!', prompt: '/card {key}' },
      DEFAULT_ACTIONS[1],
    ]);
  });

  test('saves an empty list when every button is removed', async () => {
    // given
    const { save } = setup();
    await goTo('Card buttons');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Remove Address review' }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove Merge main' }));
    await userEvent.click(saveButton());
    // then
    expect(screen.getByText('No buttons yet')).toBeInTheDocument();
    await waitFor(() => {
      expect(save).toHaveBeenCalledExactlyOnceWith({ ...raw, actions: [] });
    });
  });

  test('keeps the other VM fields when one is cleared', async () => {
    // given
    const { save } = setup(null, { ...raw, remote: { ...remote, vaultSocket: '~/vault.sock' } });
    await goTo('VM connection');
    // when
    await userEvent.clear(screen.getByLabelText('Vault gateway socket'));
    await userEvent.click(saveButton());
    // then
    const { host, user, keyPath, knownHostsPath } = remote;
    await waitFor(() => {
      expect(save).toHaveBeenCalledExactlyOnceWith({ ...raw, remote: { host, user, keyPath, knownHostsPath } });
    });
  });

  test('shows inherited card buttons instead of the defaults', async () => {
    // given
    setup(null, { base: '~/base.json' }, { actions: [{ label: 'Ship', prompt: '/ship' }] });
    // when
    await goTo('Card buttons');
    // then
    expect(screen.getByRole('group', { name: 'Ship' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Address review' })).not.toBeInTheDocument();
  });

  test('keeps inherited transcribers when one is added', async () => {
    // given
    const own = { base: '~/base.json' };
    const { save } = setup(null, own, { transcribers: raw.transcribers });
    await goTo('Dictation');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Add transcriber' }));
    await userEvent.click(saveButton());
    // then
    await waitFor(() => {
      expect(save).toHaveBeenCalledExactlyOnceWith({
        ...own,
        transcribers: [...raw.transcribers, { kind: 'whisper-cli' }],
      });
    });
  });

  test.each([
    { name: 'only the base sets', own: { base: '~/base.json' } },
    { name: 'the file and its base set', own: { base: '~/base.json', remote } },
  ])('turns off a VM connection $name when every field is cleared', async ({ own }) => {
    // given
    const { save } = setup(null, own, { remote });
    await goTo('VM connection');
    // when
    await clearRemote();
    await userEvent.click(saveButton());
    // then
    await waitFor(() => {
      expect(save).toHaveBeenCalledExactlyOnceWith({ base: '~/base.json', remote: null });
    });
  });

  test('hints at inherited single values', async () => {
    // given
    setup(null, { base: '~/base.json' }, { maxWorking: 5 });
    // when
    await goTo('Starting cards');
    // then
    expect(maxWorking()).toHaveValue(null);
    expect(maxWorking()).toHaveAttribute('placeholder', '5');
  });

  test.each([
    { name: 'with its own VM connection', own: { ...raw, remote }, base: undefined, inVm: true },
    { name: 'with an inherited VM connection', own: raw, base: { remote }, inVm: true },
    { name: 'with no VM connection', own: raw, base: undefined, inVm: false },
    { name: 'with an inherited one turned off', own: { ...raw, remote: null }, base: { remote }, inVm: false },
  ])('says whether the worktrees folder is in the VM $name', async ({ own, base, inVm }) => {
    // given
    setup(null, own, base);
    // when
    const folder = await screen.findByLabelText('Worktrees folder');
    // then
    const note = "This is a folder in the VM, but suggestions and Browse… show this computer's folders";
    expect(folder).toHaveAccessibleDescription(
      inVm ? `Required. Applies after restart. ${note}` : 'Required. Applies after restart',
    );
  });

  test('does not require a worktrees folder the base sets', async () => {
    // given
    setup(null, { base: '~/base.json' }, { worktreesDir: '~/wts' });
    // when
    const folder = await screen.findByLabelText('Worktrees folder');
    // then
    expect(folder).toHaveAccessibleDescription('Applies after restart');
    expect(folder).toHaveAttribute('placeholder', '~/wts');
  });

  test('names the empty field when a save is refused', async () => {
    // given
    setup('saving config: transcribers.1.command: Invalid input: expected string, received undefined');
    await goTo('Dictation');
    await userEvent.click(screen.getByRole('button', { name: 'Add transcriber' }));
    // when
    await userEvent.click(saveButton());
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'saving config: Dictation: New transcriber 2 needs a value for whisper-cli program',
    );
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
    expect(saveAnchorhold).toHaveBeenCalledExactlyOnceWith({ ...anchorholdRaw, search: { default_limit: 3 } });
  });

  test('saves only Maple when only its settings changed', async () => {
    // given
    const { save, saveAnchorhold, onClose } = setup();
    await screen.findByRole('button', { name: 'Anchorhold vaults' });
    await userEvent.click(screen.getByRole('checkbox', { name: 'Desktop notifications' }));
    // when
    await userEvent.click(saveButton());
    // then
    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
    expect(save).toHaveBeenCalledOnce();
    expect(saveAnchorhold).not.toHaveBeenCalled();
  });

  test('closes without saving when an Anchorhold value is typed back', async () => {
    // given
    const { saveAnchorhold, onClose } = setup();
    await goTo('Anchorhold recall');
    const score = screen.getByLabelText('Lowest match score to include (0 to 1)');
    await userEvent.clear(score);
    await userEvent.type(score, '0.45');
    // when
    await userEvent.click(saveButton());
    // then
    expect(onClose).toHaveBeenCalledOnce();
    expect(saveAnchorhold).not.toHaveBeenCalled();
  });

  test('does not save Maple again when only the Anchorhold save was refused', async () => {
    // given
    const refused = { error: 'authorizing settings change: not authorized', reindex: false };
    const { save, saveAnchorhold, onClose } = setup(null, raw, undefined, refused);
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Desktop notifications' }));
    await changeSearchLimit('3');
    await userEvent.click(saveButton());
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Maple's settings are saved, but Anchorhold's are not: authorizing settings change: not authorized",
    );
    // when
    await userEvent.click(saveButton());
    // then
    await waitFor(() => {
      expect(saveAnchorhold).toHaveBeenCalledTimes(2);
    });
    expect(save).toHaveBeenCalledOnce();
    expect(onClose).not.toHaveBeenCalled();
  });

  test('stays open and says Anchorhold is re-indexing when the save needs it', async () => {
    // given
    const { onClose } = setup(null, raw, undefined, { error: null, reindex: true });
    await changeSearchLimit('3');
    // when
    await userEvent.click(saveButton());
    // then
    expect(
      await screen.findByText('Saved. Anchorhold is re-indexing in the background; new notes show up as it goes.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  test.each([
    { name: 'a Maple field', section: 'Starting cards', label: 'Most cards working at once' },
    { name: 'an Anchorhold field', section: 'Anchorhold index and search', label: 'Results per search' },
  ])('stops saying Saved once $name is edited again', async ({ section, label }) => {
    // given
    setup(null, raw, undefined, { error: null, reindex: true });
    await changeSearchLimit('3');
    await userEvent.click(saveButton());
    await screen.findByRole('button', { name: 'Close' });
    // when
    await goTo(section);
    await userEvent.type(screen.getByLabelText(label), '1');
    // then
    expect(screen.queryByText(/^Saved\./)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeInTheDocument();
  });

  test.each([
    {
      section: 'Anchorhold vaults',
      badge: 'Adding, moving, sharing or recalling asks for your password and a YubiKey touch',
    },
    { section: 'Anchorhold recall', badge: 'Turning recall on asks for your password and a YubiKey touch' },
    {
      section: 'Anchorhold index and search',
      badge: 'Moving the index file asks for your password and a YubiKey touch',
    },
    { section: 'Xena key reminders', badge: 'Changing the script asks for your password and a YubiKey touch' },
  ])('says what asks for a password in $section', async ({ section, badge }) => {
    // given
    setup();
    // when
    await goTo(section);
    // then
    expect(screen.getByText(badge)).toBeInTheDocument();
  });

  test('locks the fields while a save is running', async () => {
    // given
    const { save } = setup();
    save.mockReturnValue(new Promise<never>(() => undefined));
    const notifications = await screen.findByRole('checkbox', { name: 'Desktop notifications' });
    await userEvent.click(notifications);
    expect(notifications.closest('[inert]')).toBeNull();
    // when
    await userEvent.click(saveButton());
    // then
    expect(notifications.closest('[inert]')).not.toBeNull();
  });

  test('leaves Anchorhold alone when the Maple save is refused', async () => {
    // given
    const { saveAnchorhold, onClose } = setup('saving config: maxWorking: too small');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Desktop notifications' }));
    await changeSearchLimit('3');
    // when
    await userEvent.click(saveButton());
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('saving config: maxWorking: too small');
    expect(saveAnchorhold).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  test('adds a vault that is private and recalled by default', async () => {
    // given
    const { saveAnchorhold } = setup();
    await goTo('Anchorhold vaults');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Add vault' }));
    const added = screen.getByRole('group', { name: 'New vault 2' });
    await userEvent.type(within(added).getByLabelText('Name'), 'work');
    await userEvent.type(within(added).getByLabelText('Folder'), '~/work');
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
    render(<SettingsDialog onClose={vi.fn()} />);
    // when
    await goTo('Anchorhold');
    // then
    expect(screen.getByText('reading Anchorhold settings: boom')).toBeInTheDocument();
  });

  test('saves only the Xena file that changed', async () => {
    // given
    const { save, saveXena, onClose } = setup();
    await changeAuditTimeout('90');
    // when
    await userEvent.click(saveButton());
    // then
    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
    const want = { version: 1, vault: '/v', check_timeout_seconds: 90 };
    expect(saveXena).toHaveBeenCalledExactlyOnceWith('audit', want);
    expect(save).not.toHaveBeenCalled();
  });

  test('stops at the first Xena file that could not be saved and says what was', async () => {
    // given
    const { saveXena, saveAnchorhold, onClose } = setup();
    saveXena.mockResolvedValueOnce(null).mockResolvedValueOnce('saving Xena backup settings: mount is not absolute');
    await changeAuditTimeout('90');
    await goTo('Xena backup');
    await userEvent.type(screen.getByLabelText('Backup drive folder'), 'b');
    await changeSearchLimit('3');
    // when
    await userEvent.click(saveButton());
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent(
      "Xena audit's settings are saved, but Xena backup's are not: saving Xena backup settings: mount is not absolute",
    );
    expect(saveAnchorhold).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  test('does not save a Xena file again when only a later one was refused', async () => {
    // given
    const { saveXena, onClose } = setup();
    saveXena.mockResolvedValueOnce(null).mockResolvedValueOnce('saving Xena backup settings: mount is not absolute');
    await changeAuditTimeout('90');
    await goTo('Xena backup');
    await userEvent.type(screen.getByLabelText('Backup drive folder'), 'b');
    await userEvent.click(saveButton());
    await screen.findByRole('alert');
    // when
    await userEvent.click(saveButton());
    // then
    await waitFor(() => {
      expect(onClose).toHaveBeenCalled();
    });
    expect(saveXena.mock.calls.map(([file]) => file)).toEqual(['audit', 'backup', 'backup']);
  });

  test('offers to create a missing Xena file', async () => {
    // given
    setup();
    // when
    await goTo('Xena backup');
    // then
    expect(screen.getByText('No settings file yet. Saving creates it.')).toBeInTheDocument();
  });

  test('shows why a Xena file could not be read instead of its fields', async () => {
    // given
    setup();
    // when
    await goTo('Xena GitHub App');
    // then
    expect(screen.getByRole('alert')).toHaveTextContent('app_id is required');
    expect(screen.getByText('Asks for YubiKey touches')).toBeInTheDocument();
    expect(screen.queryByLabelText(/App ID/)).not.toBeInTheDocument();
  });

  test('keeps the key reminder settings and keys it does not change', async () => {
    // given
    const { saveXena } = setup();
    await goTo('Xena key reminders');
    const days = screen.getByLabelText('Days of warning before a key is due');
    // when
    await userEvent.clear(days);
    await userEvent.type(days, '7');
    const key = screen.getByRole('group', { name: 'app-key' });
    await userEvent.type(within(key).getByLabelText('Owner'), 'taylor');
    await userEvent.click(saveButton());
    // then
    await waitFor(() => {
      expect(saveXena).toHaveBeenCalledExactlyOnceWith('inventory', {
        version: 1,
        settings: { warn_days: 7, jira_project: 'XENA' },
        entries: [
          {
            name: 'app-key',
            service: 'github',
            expires: '2027-01-01T00:00:00Z',
            can_spend: false,
            owner: 'taylor',
          },
          { name: 'api-key', service: 'anthropic', can_spend: true },
        ],
      });
    });
  });

  test('stops the VM once confirmed and shows its output', async () => {
    // given
    const { run, check, save } = setup();
    await goTo('Xena VM');
    expect(await screen.findByText('checking the Xena VM: vm is off')).toBeInTheDocument();
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Stop…' }));
    await userEvent.click(screen.getByRole('button', { name: 'Stop the VM' }));
    // then
    expect(run).toHaveBeenCalledExactlyOnceWith('stop');
    expect(await screen.findByText('vm already stopped')).toBeInTheDocument();
    expect(screen.getByText('VM stopped.')).toBeInTheDocument();
    expect(check).toHaveBeenCalledTimes(2);
    expect(save).not.toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Send Maple settings to the VM' })).not.toBeInTheDocument();
  });

  test.each([
    {
      name: 'cancelled',
      cancel: (confirm: HTMLElement) => userEvent.click(within(confirm).getByRole('button', { name: 'Cancel' })),
    },
    {
      name: 'cancelled with Escape',
      cancel: (confirm: HTMLElement) => fireEvent(confirm, new Event('cancel', { cancelable: true })),
    },
  ])('leaves the VM and Settings alone when stopping is $name', async ({ cancel }) => {
    // given
    const { run, onClose } = setup();
    await goTo('Xena VM');
    await userEvent.click(screen.getByRole('button', { name: 'Stop…' }));
    const confirm = screen.getByRole('dialog', { name: 'Stop the Xena VM?' });
    // when
    await cancel(confirm);
    // then
    expect(confirm).not.toBeInTheDocument();
    expect(run).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  test.each([
    { name: 'a success', result: { action: 'start' as const, error: null, output: [] }, text: 'VM started.' },
    { name: 'a failure', result: { action: 'stop' as const, error: 'busy', output: [] }, text: 'busy' },
  ])('dismisses the notice for $name', async ({ result, text }) => {
    // given
    useMaple.setState({ xenaResult: result });
    setup();
    await goTo('Xena VM');
    expect(screen.getByText(text)).toBeInTheDocument();
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    // then
    expect(screen.queryByText(text)).not.toBeInTheDocument();
  });

  test('offers only Close in the Xena VM section, which has nothing to save', async () => {
    // given
    const { save, saveXena, onClose } = setup();
    await goTo('Xena VM');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    // then
    expect(screen.queryByRole('button', { name: 'Save and reload' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledOnce();
    expect(save).not.toHaveBeenCalled();
    expect(saveXena).not.toHaveBeenCalled();
  });

  test('shows nothing when the password prompt is cancelled', async () => {
    // given
    useMaple.setState({ xenaResult: { action: 'start', error: 'busy', output: [] } });
    const { run } = setup();
    run.mockResolvedValue(null);
    await goTo('Xena VM');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Stop…' }));
    await userEvent.click(screen.getByRole('button', { name: 'Stop the VM' }));
    // then
    expect(await screen.findByRole('button', { name: 'Stop…' })).toBeEnabled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByText('VM stopped.')).not.toBeInTheDocument();
    expect(useMaple.getState().xenaResult).toBeNull();
  });

  test('says when a command with no output worked', async () => {
    // given
    const { run } = setup();
    run.mockResolvedValue({ error: null, output: [] });
    await goTo('Xena VM');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Start' }));
    // then
    expect(await screen.findByText('VM started.')).toBeInTheDocument();
  });

  test('keeps a running VM command busy and blocks the others when its section is reopened', async () => {
    // given
    const { run } = setup();
    run.mockReturnValue(new Promise<never>(() => undefined));
    await goTo('Xena VM');
    await userEvent.click(screen.getByRole('button', { name: 'Start' }));
    // when
    await goTo('General');
    await goTo('Xena VM');
    // then
    expect(screen.getByRole('button', { name: 'Starting; touch your YubiKey…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Stop…' })).toBeDisabled();
  });

  test('shows the result of a VM command that ended while Settings was closed', async () => {
    // given
    const { run } = setup();
    let finish: (result: XenaActionResult) => void = () => undefined;
    run.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    await goTo('Xena VM');
    await userEvent.click(screen.getByRole('button', { name: 'Start' }));
    cleanup();
    // when
    await act(async () => {
      finish({ error: 'running xena vm start: no touch', output: [] });
      await Promise.resolve();
    });
    setup();
    await goTo('Xena VM');
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('running xena vm start: no touch');
  });

  test('shows the versions in the VM as the status changes', async () => {
    // given
    setup();
    await goTo('Xena VM');
    expect(screen.getByText(/unknown until the next update/)).toBeInTheDocument();
    // when
    const vmVersions = { xena: 'v0.5.64', dotclaude: 'a699dcb1234', claudeCode: '2.1.346' };
    act(() => {
      useMaple.setState({ xenaStatus: { red: false, reasons: [], checkedAt: '', vmVersions } });
    });
    // then
    expect(screen.getByText(/Xena v0.5.64, dotclaude a699dcb, Claude Code 2.1.346/)).toBeInTheDocument();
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
    expect(screen.queryByRole('button', { name: 'Save and reload' })).not.toBeInTheDocument();
  });

  test.each([
    {
      name: 'how many are still busy',
      result: { restarted: 3, busy: 1, failed: 0 },
      text: 'Restarted 3 sessions. 1 session still working or waiting on you; restart again once they finish.',
      tone: 'info',
    },
    {
      name: 'one session and none busy',
      result: { restarted: 1, busy: 0, failed: 0 },
      text: 'Restarted 1 session.',
      tone: 'info',
    },
    {
      name: 'how many failed',
      result: { restarted: 0, busy: 2, failed: 1 },
      text:
        'Restarted 0 sessions. 2 sessions still working or waiting on you; restart again once they finish. ' +
        '1 session could not restart; see main.log.',
      tone: 'warning',
    },
  ])('restarts idle sessions and says $name', async ({ result, text, tone }) => {
    // given
    setup();
    window.maple.xena.restartSessions = vi.fn(() => Promise.resolve(result));
    await goTo('Xena VM');
    // when
    await userEvent.click(await screen.findByRole('button', { name: 'Restart idle sessions' }));
    // then
    expect(await screen.findByText(text)).toHaveAttribute('data-tone', tone);
  });

  test('says why restarting sessions failed', async () => {
    // given
    setup();
    window.maple.xena.restartSessions = vi.fn(() => Promise.reject(new Error('no runner')));
    await goTo('Xena VM');
    // when
    await userEvent.click(await screen.findByRole('button', { name: 'Restart idle sessions' }));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('restarting sessions: no runner');
  });

  test('warns about VM setup files it could not read and marks missing values', async () => {
    // given
    setup();
    window.maple.xena.guardrails = vi.fn(() =>
      Promise.resolve({
        vm: { cpus: 8 },
        hosts: [],
        tokenHosts: [],
        alwaysHosts: [],
        errors: ['reading /var/lib/xena-proxy/overlay.yaml: no such file'],
      }),
    );
    // when
    await goTo('Xena VM setup');
    // then
    expect(await screen.findByText('reading /var/lib/xena-proxy/overlay.yaml: no such file')).toBeInTheDocument();
    expect(screen.getByRole('row', { name: /Memory/ })).toHaveTextContent('—');
    expect(screen.getAllByText('None')).toHaveLength(3);
  });

  test('blocks restarting sessions while a VM command runs', async () => {
    // given
    const { run } = setup();
    run.mockReturnValue(new Promise<never>(() => undefined));
    await goTo('Xena VM');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Start' }));
    // then
    expect(screen.getByRole('button', { name: 'Restart idle sessions' })).toBeDisabled();
    expect(screen.getByText('Wait for the VM command to finish')).toBeInTheDocument();
  });

  test('hides the Xena sections when Xena is not installed', async () => {
    // given
    fakeMaple({
      xena: { settings: vi.fn(() => Promise.resolve({ files: {}, error: 'reading Xena settings: missing' })) },
    });
    render(<SettingsDialog onClose={vi.fn()} />);
    // when
    const nav = await screen.findByRole('navigation', { name: 'Settings sections' });
    await act(() => Promise.resolve());
    // then
    expect(within(nav).queryByRole('button', { name: 'Xena VM' })).not.toBeInTheDocument();
  });
});
