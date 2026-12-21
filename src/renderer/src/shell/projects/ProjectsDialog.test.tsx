import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeMaple } from '../../testing/fakeMaple';
import { ProjectsDialog } from './ProjectsDialog';

const maple = { name: 'Maple', jiraKey: 'MPL', jiraBoardId: 1, repo: 'tahardi/maple', plannerDir: '~/code/maple' };
const digDays = { name: 'Dig Days', jiraKey: 'DIG', jiraBoardId: 2, repo: 'tahardi/dig', plannerDir: '~/code/dig' };
const halo = { name: 'Halo', jiraKey: 'HALO', jiraBoardId: 7, repo: 'tahardi/halo', plannerDir: '~/code/halo' };
const both = { worktreesDir: '~/wts', projects: [maple, digDays] };
const remote = { host: '192.0.2.5', user: 'dev', keyPath: '~/.ssh/id', knownHostsPath: '~/kh' };

type Raw = Record<string, unknown>;

function setup(raw: Raw = both, result: string | null = null, inherited?: Raw) {
  const save = vi.fn<(next: Raw) => Promise<string | null>>(() => Promise.resolve(result));
  fakeMaple({ config: { raw: vi.fn(() => Promise.resolve({ raw, error: null, inherited })), save } });
  const onClose = vi.fn();
  render(<ProjectsDialog onClose={onClose} />);
  return { save, onClose };
}

const cards = async () => (await screen.findAllByRole('listitem')).map((item) => item.getAttribute('aria-label'));
const addButton = () => screen.findByRole('button', { name: 'Add project' });

async function removeDigDays() {
  await userEvent.click(await screen.findByRole('button', { name: 'Remove Dig Days (DIG)' }));
  const confirm = screen.getByRole('dialog', { name: 'Remove Dig Days (DIG)?' });
  await userEvent.click(within(confirm).getByRole('button', { name: 'Remove from Maple' }));
}

async function fillHalo() {
  await userEvent.type(await screen.findByLabelText('Name'), halo.name);
  await userEvent.type(screen.getByLabelText('Jira key'), halo.jiraKey);
  await userEvent.type(screen.getByLabelText('Jira board ID'), String(halo.jiraBoardId));
  await userEvent.type(screen.getByLabelText('GitHub repo'), halo.repo);
  await userEvent.type(screen.getByLabelText('Planner folder'), halo.plannerDir);
}

describe('ProjectsDialog', () => {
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
    await fillHalo();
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
    await fillHalo();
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
    await fillHalo();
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
    await fillHalo();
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

  test.each([
    { name: 'says the planner folder is in the VM with a VM connection', raw: { ...both, remote }, noted: true },
    { name: 'leaves the VM note off without a VM connection', raw: both, noted: false },
  ])('$name', async ({ raw, noted }) => {
    // when
    setup(raw);
    // then
    const description = (await screen.findByLabelText('Planner folder')).getAttribute('aria-describedby') ?? '';
    expect(document.getElementById(description)?.textContent.includes('folder in the VM')).toBe(noted);
  });
});
