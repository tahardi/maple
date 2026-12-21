import type { TabsApi } from '@shared/api/tabs';
import type { TabState } from '@shared/types/tabs/tabState';
import type { RawConfig } from '@shared/types/config/rawConfig';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useMaple } from '../../store';
import { fakeMaple } from '../../testing/fakeMaple';
import { ProjectsDialog } from './ProjectsDialog';

const maple = { name: 'Maple', jiraKey: 'MPL', jiraBoardId: 1, repo: 'tahardi/maple', plannerDir: '~/code/maple' };
const digDays = { name: 'Dig Days', jiraKey: 'DIG', jiraBoardId: 2, repo: 'tahardi/dig', plannerDir: '~/code/dig' };
const halo = { name: 'Halo', jiraKey: 'HALO', jiraBoardId: 7, repo: 'tahardi/halo', plannerDir: '~/code/halo' };
const both = { worktreesDir: '~/wts', projects: [maple, digDays] };
const remote = { host: '192.0.2.5', user: 'dev', keyPath: '~/.ssh/id', knownHostsPath: '~/kh' };
const unreadable: RawConfig = { raw: null, error: 'reading config: bad JSON' };

type Raw = Record<string, unknown>;

function setup(raw: Raw = both, result: string | null = null, inherited?: Raw) {
  const save = vi.fn<(next: Raw) => Promise<string | null>>(() => Promise.resolve(result));
  const read = vi.fn<() => Promise<RawConfig>>(() => Promise.resolve({ raw, error: null, inherited }));
  const close = vi.fn<TabsApi['close']>(() => Promise.resolve({ closed: true, needsConfirm: false }));
  const unqueue = vi.fn<TabsApi['unqueue']>(() => Promise.resolve());
  const queue = { working: 0, limit: 4, waitingFor: null, gapSeconds: 90, failure: null };
  const queued = [
    { projectKey: 'MPL', cardKey: 'MPL-7' },
    { projectKey: 'DIG', cardKey: 'DIG-7' },
  ];
  fakeMaple({
    config: { raw: read, save },
    tabs: { close, unqueue, startQueue: () => Promise.resolve({ ...queue, cards: queued }) },
  });
  const onClose = vi.fn();
  render(<ProjectsDialog onClose={onClose} />);
  return { save, read, close, unqueue, onClose };
}

const cards = async () => (await screen.findAllByRole('listitem')).map((item) => item.getAttribute('aria-label'));
const addButton = () => screen.findByRole('button', { name: 'Add project' });

async function removeDigDays() {
  await userEvent.click(await screen.findByRole('button', { name: 'Remove Dig Days (DIG)' }));
  const confirm = screen.getByRole('dialog', { name: 'Remove Dig Days (DIG)?' });
  await userEvent.click(within(confirm).getByRole('button', { name: 'Remove from Maple' }));
}

async function fill(project: typeof halo) {
  await userEvent.type(await screen.findByLabelText('Name'), project.name);
  await userEvent.type(screen.getByLabelText('Jira key'), project.jiraKey);
  await userEvent.type(screen.getByLabelText('Jira board ID'), String(project.jiraBoardId));
  await userEvent.type(screen.getByLabelText('GitHub repo'), project.repo);
  await userEvent.type(screen.getByLabelText('Planner folder'), project.plannerDir);
}

function tab(id: string, projectKey: string, kind: TabState['kind']): TabState {
  return { id, projectKey, kind, cardKey: null, sessionId: id, worktreePath: null, worktreePaths: [] };
}

const openTabs = [
  tab('maple-card', 'MPL', 'card'),
  tab('dig-card', 'DIG', 'card'),
  tab('dig-planner', 'DIG', 'planner'),
  tab('vault', 'DIG', 'vault'),
];

const projectsDialog = () => screen.getByRole('dialog', { name: 'Projects' });

const leaving = [
  { name: 'Close', leave: () => userEvent.click(screen.getByRole('button', { name: 'Close' })) },
  {
    name: 'Escape',
    leave: () => Promise.resolve(fireEvent(projectsDialog(), new Event('cancel', { cancelable: true }))),
  },
  {
    name: 'a click outside',
    leave: () => {
      fireEvent.mouseDown(projectsDialog(), { clientX: 500, clientY: 500 });
      return Promise.resolve(fireEvent.click(projectsDialog(), { clientX: 500, clientY: 500 }));
    },
  },
];

describe('ProjectsDialog', () => {
  beforeEach(() => {
    useMaple.setState(useMaple.getInitialState(), true);
  });

  test('lists every project with its Jira key and repo', async () => {
    // when
    setup();
    // then
    const card = await screen.findByRole('listitem', { name: 'Dig Days (DIG)' });
    expect(await cards()).toEqual(['Maple (MPL)', 'Dig Days (DIG)']);
    expect(within(card).getByText('DIG')).toBeInTheDocument();
    expect(card).toHaveTextContent('tahardi/dig');
    expect(card).toHaveTextContent('~/code/dig');
  });

  test('removing a project asks first, then saves the config without it', async () => {
    // given
    const { save } = setup();
    // when
    await userEvent.click(await screen.findByRole('button', { name: 'Remove Dig Days (DIG)' }));
    // then
    const confirm = screen.getByRole('dialog', { name: 'Remove Dig Days (DIG)?' });
    expect(confirm).toHaveTextContent('Its repo, worktrees and Jira space are not touched.');
    expect(save).not.toHaveBeenCalled();
    // when
    await userEvent.click(within(confirm).getByRole('button', { name: 'Remove from Maple' }));
    // then
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Remove Dig Days (DIG)?' })).not.toBeInTheDocument();
    });
    expect(save).toHaveBeenCalledExactlyOnceWith({ ...both, projects: [maple] });
    expect(await cards()).toEqual(['Maple (MPL)']);
  });

  test('keeps the last project and says why', async () => {
    // when
    setup({ ...both, projects: [maple] });
    // then
    const remove = await screen.findByRole('button', { name: 'Remove Maple (MPL)' });
    expect(remove).toBeDisabled();
    expect(remove).toHaveAccessibleDescription('Maple needs at least one project');
  });

  test('adds a project from the form', async () => {
    // given
    const { save } = setup();
    await fill(halo);
    // when
    await userEvent.click(await addButton());
    // then
    await waitFor(() => {
      expect(screen.getByLabelText('Name')).toHaveValue('');
    });
    expect(save).toHaveBeenCalledExactlyOnceWith({ ...both, projects: [maple, digDays, { otherRepos: [], ...halo }] });
    expect(await cards()).toEqual(['Maple (MPL)', 'Dig Days (DIG)', 'Halo (HALO)']);
  });

  test('keeps Add project off until the required fields are filled', async () => {
    // given
    setup();
    expect(await addButton()).toBeDisabled();
    expect(await addButton()).toHaveAccessibleDescription('Fill in every field but Other repos');
    // when
    await fill(halo);
    // then
    expect(await addButton()).toBeEnabled();
  });

  test('Close closes the dialog', async () => {
    // given
    const { onClose } = setup();
    await addButton();
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    // then
    expect(onClose).toHaveBeenCalledOnce();
  });

  test('shows the save error', async () => {
    // given
    setup(both, 'saving config: duplicate jiraKey HALO');
    await fill(halo);
    // when
    await userEvent.click(await addButton());
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('saving config: duplicate jiraKey HALO');
    expect(screen.getByLabelText('Name')).toHaveValue('Halo');
    expect(await cards()).toEqual(['Maple (MPL)', 'Dig Days (DIG)']);
  });

  test('stays open while a save is running', async () => {
    // given
    const { save, onClose } = setup();
    save.mockReturnValue(new Promise<never>(() => undefined));
    await fill(halo);
    // when
    await userEvent.click(await addButton());
    const dialog = screen.getByRole('dialog', { name: 'Projects' });
    fireEvent.mouseDown(dialog, { clientX: 500, clientY: 500 });
    fireEvent.click(dialog, { clientX: 500, clientY: 500 });
    fireEvent(dialog, new Event('cancel', { cancelable: true }));
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    // then
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Remove Maple (MPL)' })).toBeDisabled();
  });

  test("shows the base config's projects and saves the full list on the first change", async () => {
    // given
    const own = { base: '~/.config/maple/config.json', remote };
    const { save } = setup(own, null, both);
    expect(await cards()).toEqual(['Maple (MPL)', 'Dig Days (DIG)']);
    // when
    await removeDigDays();
    // then
    expect(save).toHaveBeenCalledExactlyOnceWith({ ...own, projects: [maple] });
  });

  test("adding a project keeps the base config's projects", async () => {
    // given
    const own = { base: '~/.config/maple/config.json', remote };
    const { save } = setup(own, null, both);
    await fill(halo);
    // when
    await userEvent.click(await addButton());
    // then
    await waitFor(() => {
      expect(save).toHaveBeenCalledExactlyOnceWith({
        ...own,
        projects: [maple, digDays, { otherRepos: [], ...halo }],
      });
    });
  });

  test('keeps changes made to the config after the dialog opened', async () => {
    // given
    const { save, read } = setup();
    await fill(halo);
    const other = { ...maple, name: 'Other', jiraKey: 'OTH' };
    read.mockResolvedValue({ raw: { ...both, maxWorking: 3, projects: [maple, digDays, other] }, error: null });
    // when
    await userEvent.click(await addButton());
    await removeDigDays();
    // then
    expect(save).toHaveBeenNthCalledWith(1, {
      ...both,
      maxWorking: 3,
      projects: [maple, digDays, other, { otherRepos: [], ...halo }],
    });
    expect(save).toHaveBeenNthCalledWith(2, { ...both, maxWorking: 3, projects: [maple, other] });
  });

  test('a refused remove shows the error and keeps the project', async () => {
    // given
    setup(both, 'saving config: disk full');
    // when
    await removeDigDays();
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('saving config: disk full');
    expect(screen.queryByRole('dialog', { name: 'Remove Dig Days (DIG)?' })).not.toBeInTheDocument();
    expect(await cards()).toEqual(['Maple (MPL)', 'Dig Days (DIG)']);
  });

  test('shows why a save threw and lets it be tried again', async () => {
    // given
    const { save } = setup();
    save.mockRejectedValue(new Error('saving config: window closed'));
    await fill(halo);
    // when
    await userEvent.click(await addButton());
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('saving config: window closed');
    expect(await addButton()).toBeEnabled();
  });

  test('a config that cannot be read shows only the error', async () => {
    // given
    fakeMaple({ config: { raw: () => Promise.resolve(unreadable) } });
    // when
    render(<ProjectsDialog onClose={vi.fn()} />);
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('reading config: bad JSON');
    expect(screen.queryByRole('heading', { name: 'Your projects' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add project' })).not.toBeInTheDocument();
  });

  test('Close works when the config cannot be read', async () => {
    // given
    fakeMaple({ config: { raw: () => Promise.resolve(unreadable) } });
    const onClose = vi.fn();
    render(<ProjectsDialog onClose={onClose} />);
    await screen.findByRole('alert');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    // then
    expect(onClose).toHaveBeenCalledOnce();
  });

  test('a config that turns unreadable stops the save and keeps the form', async () => {
    // given
    const { save, read } = setup();
    await fill(halo);
    read.mockResolvedValue(unreadable);
    // when
    await userEvent.click(await addButton());
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('reading config: bad JSON');
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Name')).toHaveValue('Halo');
    expect(await addButton()).toBeEnabled();
  });

  test.each(['mpl', 'MY_KEY', 'M', '1MP'])('keeps Add project off for the Jira key %s', async (jiraKey) => {
    // given
    setup();
    // when
    await fill({ ...halo, jiraKey });
    // then
    expect(await addButton()).toBeDisabled();
    expect(await addButton()).toHaveAccessibleDescription(
      'The Jira key must be two or more capital letters and digits, like MPL',
    );
  });

  test('names the project and field in a save error', async () => {
    // given
    setup(both, 'saving config: projects.2.repo: must be owner/name');
    await fill({ ...halo, repo: 'halo' });
    // when
    await userEvent.click(await addButton());
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('saving config: GitHub repo of Halo must be owner/name');
  });

  test.each([
    { name: 'says the planner folder is in the VM with a VM connection', raw: { ...both, remote }, noted: true },
    {
      name: "says the planner folder is in the VM with the base's VM connection",
      raw: both,
      inherited: { remote },
      noted: true,
    },
    { name: 'leaves the VM note off without a VM connection', raw: both, noted: false },
  ])('$name', async ({ raw, inherited, noted }) => {
    // when
    setup(raw, null, inherited);
    // then
    const description = (await screen.findByLabelText('Planner folder')).getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(description)?.textContent.includes('folder in the VM')).toBe(noted);
  });

  test('removing a project closes its tabs after the save and stops their sessions', async () => {
    // given
    const { save, close, unqueue } = setup();
    useMaple.setState({ tabs: openTabs });
    const calls: string[] = [];
    save.mockImplementation(() => Promise.resolve(calls.push('save')).then(() => null));
    unqueue.mockImplementation((key) => Promise.resolve(calls.push(`unqueue ${key}`)).then(() => undefined));
    close.mockImplementation((id) =>
      Promise.resolve(calls.push(`close ${id}`)).then(() => ({ closed: true, needsConfirm: false })),
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Remove Dig Days (DIG)' }));
    const confirm = screen.getByRole('dialog', { name: 'Remove Dig Days (DIG)?' });
    expect(confirm).toHaveTextContent('Its 2 open Claude sessions stop and their tabs close, even ones still working.');
    // when
    await userEvent.click(within(confirm).getByRole('button', { name: 'Remove from Maple' }));
    // then
    await waitFor(() => {
      expect(calls).toEqual(['save', 'unqueue DIG-7', 'close dig-card', 'close dig-planner']);
    });
    expect(close).toHaveBeenCalledWith('dig-card', true);
  });

  test.each([
    { name: 'one open session', tabs: openTabs.slice(1, 2), want: /Its open Claude session stops and its tab closes/ },
    { name: 'no open sessions', tabs: [], want: /Jira space are not touched\.$/ },
  ])('the remove question fits $name', async ({ tabs, want }) => {
    // given
    setup();
    useMaple.setState({ tabs });
    // when
    await userEvent.click(await screen.findByRole('button', { name: 'Remove Dig Days (DIG)' }));
    // then
    expect(screen.getByText(want)).toBeInTheDocument();
  });

  test('a refused remove leaves the tabs open', async () => {
    // given
    const { close, unqueue } = setup(both, 'saving config: disk full');
    useMaple.setState({ tabs: openTabs });
    // when
    await removeDigDays();
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('saving config: disk full');
    expect(close).not.toHaveBeenCalled();
    expect(unqueue).not.toHaveBeenCalled();
  });

  test('says when a tab of a removed project could not close', async () => {
    // given
    const { close } = setup();
    useMaple.setState({ tabs: openTabs });
    close.mockRejectedValue(new Error('closing tab: stuck'));
    // when
    await removeDigDays();
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('closing tab: stuck');
    expect(close).toHaveBeenCalledTimes(2);
    expect(await cards()).toEqual(['Maple (MPL)']);
  });

  test.each(leaving)('$name asks before discarding a half-filled form', async ({ leave }) => {
    // given
    const { onClose } = setup();
    await userEvent.type(await screen.findByLabelText('Name'), 'Halo');
    // when
    await leave();
    // then
    expect(screen.getByRole('dialog', { name: 'Discard this project?' })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  test.each(leaving)('$name closes at once when the form is empty again', async ({ leave }) => {
    // given
    const { onClose } = setup();
    await userEvent.type(await screen.findByLabelText('Name'), 'Halo');
    await userEvent.clear(screen.getByLabelText('Name'));
    // when
    await leave();
    // then
    expect(onClose).toHaveBeenCalledOnce();
  });

  test.each([
    { name: 'Discard closes the dialog', button: 'Discard', closes: 1 },
    { name: 'Cancel keeps the form', button: 'Cancel', closes: 0 },
  ])('$name', async ({ button, closes }) => {
    // given
    const { onClose } = setup();
    await userEvent.type(await screen.findByLabelText('Name'), 'Halo');
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    const confirm = screen.getByRole('dialog', { name: 'Discard this project?' });
    // when
    await userEvent.click(within(confirm).getByRole('button', { name: button }));
    // then
    expect(onClose).toHaveBeenCalledTimes(closes);
    expect(screen.queryByRole('dialog', { name: 'Discard this project?' })).not.toBeInTheDocument();
    expect(screen.getByLabelText('Name')).toHaveValue('Halo');
  });
});
