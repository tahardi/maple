import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeMaple } from '../../testing/fakeMaple';
import { ProjectsDialog } from './ProjectsDialog';

const maple = { name: 'Maple', jiraKey: 'MPL', jiraBoardId: 1, plannerDir: '~/code/maple', repo: 'tahardi/maple' };
const dig = { name: 'Dig Days', jiraKey: 'DIG', jiraBoardId: 2, plannerDir: '~/code/dig', repo: 'tahardi/dig-days' };

function setup(projects: readonly object[] = [maple, dig], result: string | null = null) {
  const raw = { worktreesDir: '~/wts', projects };
  const save = vi.fn<(next: Record<string, unknown>) => Promise<string | null>>(() => Promise.resolve(result));
  fakeMaple({ config: { raw: vi.fn(() => Promise.resolve({ raw, error: null })), save } });
  const onClose = vi.fn();
  render(<ProjectsDialog onClose={onClose} />);
  return { raw, save, onClose };
}

const row = (name: string) => screen.getByRole('listitem', { name });

describe('ProjectsDialog', () => {
  test('lists every project with its Jira key and repo', async () => {
    // given
    setup();
    // when
    const items = await screen.findAllByRole('listitem');
    // then
    expect(items.map((i) => i.getAttribute('aria-label'))).toEqual(['Maple (MPL)', 'Dig Days (DIG)']);
    expect(items[0]).toHaveTextContent('tahardi/maple');
  });

  test('removing a project asks first, then saves the config without it', async () => {
    // given
    const { raw, save } = setup();
    await screen.findAllByRole('listitem');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Remove Dig Days (DIG)' }));
    await userEvent.click(screen.getByRole('button', { name: 'Remove from Maple' }));
    // then
    await waitFor(() => {
      expect(save).toHaveBeenCalledWith({ ...raw, projects: [maple] });
    });
  });

  test('keeps the last project and says why', async () => {
    // given
    setup([maple]);
    // when
    await screen.findAllByRole('listitem');
    // then
    expect(within(row('Maple (MPL)')).getByRole('button', { name: 'Remove Maple (MPL)' })).toBeDisabled();
    expect(screen.getByText('Maple needs at least one project')).toBeInTheDocument();
  });

  test('adds a project from the form', async () => {
    // given
    const { raw, save } = setup([maple]);
    await screen.findAllByRole('listitem');
    // when
    await userEvent.type(screen.getByLabelText('Name'), 'Anchorhold');
    await userEvent.type(screen.getByLabelText('Jira key'), 'ANCR');
    await userEvent.type(screen.getByLabelText('Jira board ID'), '7');
    await userEvent.type(screen.getByLabelText('Planner folder'), '~/code/anchorhold');
    await userEvent.type(screen.getByLabelText('GitHub repo'), 'tahardi/anchorhold');
    await userEvent.type(screen.getByLabelText('Other repos'), 'tahardi/dotclaude, tahardi/xena');
    await userEvent.click(screen.getByRole('button', { name: 'Add project' }));
    // then
    await waitFor(() => {
      expect(save).toHaveBeenCalledWith({
        ...raw,
        projects: [
          maple,
          {
            name: 'Anchorhold',
            jiraKey: 'ANCR',
            jiraBoardId: 7,
            plannerDir: '~/code/anchorhold',
            repo: 'tahardi/anchorhold',
            otherRepos: ['tahardi/dotclaude', 'tahardi/xena'],
          },
        ],
      });
    });
  });

  test('keeps Add project off until the required fields are filled', async () => {
    // given
    setup([maple]);
    await screen.findAllByRole('listitem');
    // when
    await userEvent.type(screen.getByLabelText('Name'), 'Anchorhold');
    // then
    expect(screen.getByRole('button', { name: 'Add project' })).toBeDisabled();
    expect(screen.getByText('Fill in every field but Other repos')).toBeInTheDocument();
  });

  test('Close closes the dialog', async () => {
    // given
    const { onClose } = setup();
    await screen.findAllByRole('listitem');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    // then
    expect(onClose).toHaveBeenCalledOnce();
  });

  test('shows the save error', async () => {
    // given
    setup([maple], 'saving config: duplicate jiraKey MPL');
    await screen.findAllByRole('listitem');
    // when
    await userEvent.type(screen.getByLabelText('Name'), 'Again');
    await userEvent.type(screen.getByLabelText('Jira key'), 'MPL');
    await userEvent.type(screen.getByLabelText('Jira board ID'), '1');
    await userEvent.type(screen.getByLabelText('Planner folder'), '~/x');
    await userEvent.type(screen.getByLabelText('GitHub repo'), 'tahardi/x');
    await userEvent.click(screen.getByRole('button', { name: 'Add project' }));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('saving config: duplicate jiraKey MPL');
  });
});
