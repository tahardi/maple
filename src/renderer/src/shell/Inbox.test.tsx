import type { Card } from '@shared/types/jira/card';
import type { Sprint } from '@shared/types/jira/sprint';
import type { Dot } from '@shared/types/tabs/dot';
import type { TabState } from '@shared/types/tabs/tabState';
import type { TabStatus } from '@shared/types/tabs/tabStatus';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useMaple } from '../store';
import { FAKE_CONFIG, fakeMaple } from '../testing/fakeMaple';
import { Inbox } from './Inbox';

const tab = (id: string, projectKey: string, kind: TabState['kind'], cardKey: string | null): TabState => ({
  id,
  projectKey,
  kind,
  cardKey,
  sessionId: `s-${id}`,
  worktreePath: null,
  worktreePaths: [],
});
const status = (tabId: string, dot: Dot): TabStatus => ({
  tabId,
  dot,
  sessionAlive: true,
  exitCode: null,
  resumeFailed: false,
  sync: null,
});
const card = (key: string, points: number | null): Card => ({
  key,
  summary: key,
  status: 'In Review',
  points,
  labels: [],
  blockedBy: [],
  epic: null,
  assignee: null,
  descriptionMd: '',
  url: `https://jira/${key}`,
});
const sprint = (cards: Card[]) => ({
  data: { id: 1, name: 'Sprint', startDate: '2026-10-13', endDate: '2026-10-27', cards } satisfies Sprint,
  error: null,
  fetchedAt: '2026-10-19T10:00:00.000Z',
});
const minutesAgo = (m: number) => Date.now() - m * 60_000;

describe('Inbox', () => {
  beforeEach(() => {
    fakeMaple({
      jira: {
        sprint: vi.fn((key: string) =>
          Promise.resolve(key === 'DIG' ? sprint([card('DIG-1', 3)]) : sprint([card('BEAR-2', 5)])),
        ),
      },
    });
    useMaple.setState(useMaple.getInitialState(), true);
    useMaple.setState({
      config: FAKE_CONFIG,
      projectKey: 'BEAR',
      tabs: [
        tab('t1', 'BEAR', 'card', 'BEAR-1'),
        tab('t2', 'BEAR', 'card', 'BEAR-2'),
        tab('t3', 'DIG', 'card', 'DIG-1'),
        tab('p1', 'DIG', 'planner', null),
      ],
      statuses: {
        t1: status('t1', 'working'),
        t2: status('t2', 'waiting'),
        t3: status('t3', 'ready'),
      },
      since: { t1: minutesAgo(40), t2: minutesAgo(10), t3: minutesAgo(25) },
    });
  });

  test('shows the count of tabs needing Taylor', () => {
    // given
    render(<Inbox />);
    // when
    const button = screen.getByRole('button', { name: /^Inbox/ });
    // then
    expect(button).toHaveTextContent('Inbox 2');
  });

  test('opening lists items oldest first with project and dot, and the ready points total', async () => {
    // given
    useMaple.setState({
      tabs: [...useMaple.getState().tabs, tab('t4', 'DIG', 'card', 'DIG-9')],
      statuses: { ...useMaple.getState().statuses, t4: status('t4', 'waiting') },
      since: { ...useMaple.getState().since, t4: minutesAgo(5) },
    });
    render(<Inbox />);
    // when
    await userEvent.click(screen.getByRole('button', { name: /^Inbox/ }));
    // then
    expect(await screen.findByText('Ready: 3 pts')).toBeInTheDocument();
    const rows = screen.getAllByRole('listitem').map((r) => r.textContent);
    expect(rows).toEqual([
      'DIG-1 · Dig Days · Ready for review',
      'BEAR-2 · Bearclave · Needs you',
      'DIG-9 · Dig Days · Needs you',
    ]);
  });

  test('clicking a card row selects its project and activates the tab', async () => {
    // given
    const selectProject = vi.fn();
    useMaple.setState({ selectProject });
    render(<Inbox />);
    await userEvent.click(screen.getByRole('button', { name: /^Inbox/ }));
    // when
    await userEvent.click(await screen.findByRole('button', { name: /^DIG-1/ }));
    // then
    expect(selectProject).toHaveBeenCalledWith('DIG', 't3');
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  test('clicking a planner row selects its project and shows Home', async () => {
    // given
    const selectProject = vi.fn();
    useMaple.setState({
      selectProject,
      statuses: { ...useMaple.getState().statuses, p1: status('p1', 'waiting') },
      since: { ...useMaple.getState().since, p1: minutesAgo(1) },
    });
    render(<Inbox />);
    await userEvent.click(screen.getByRole('button', { name: /^Inbox/ }));
    // when
    await userEvent.click(await screen.findByRole('button', { name: /^Planner/ }));
    // then
    expect(selectProject).toHaveBeenCalledWith('DIG', null);
  });

  test('clicking a vault row selects its project and activates the vault tab', async () => {
    // given
    const selectProject = vi.fn();
    useMaple.setState({
      selectProject,
      tabs: [...useMaple.getState().tabs, tab('v1', 'DIG', 'vault', null)],
      statuses: { ...useMaple.getState().statuses, v1: status('v1', 'waiting') },
      since: { ...useMaple.getState().since, v1: minutesAgo(1) },
    });
    render(<Inbox />);
    await userEvent.click(screen.getByRole('button', { name: /^Inbox/ }));
    // when
    await userEvent.click(await screen.findByRole('button', { name: /^Vault/ }));
    // then
    expect(selectProject).toHaveBeenCalledWith('DIG', 'v1');
  });

  test('a visited tab leaves the inbox until its dot changes again', async () => {
    // given
    render(<Inbox />);
    const button = screen.getByRole('button', { name: /^Inbox/ });
    await userEvent.click(button);
    await userEvent.click(await screen.findByRole('button', { name: /^DIG-1/ }));
    const afterVisit = button.textContent;
    act(() => {
      useMaple.getState().activate('t1');
    });
    // when
    act(() => {
      useMaple.getState().setStatus(status('t3', 'waiting'));
    });
    // then
    expect(afterVisit).toBe('Inbox 1');
    expect(button).toHaveTextContent('Inbox 2');
  });

  test('Clear all… asks with a confirm that is not danger', async () => {
    // given
    render(<Inbox />);
    const button = screen.getByRole('button', { name: /^Inbox/ });
    await userEvent.click(button);
    // when
    await userEvent.click(await screen.findByRole('button', { name: 'Clear all…' }));
    // then
    const dialog = screen.getByRole('dialog', { name: 'Clear all?' });
    expect(dialog).toHaveTextContent('Every item leaves the inbox until its tab changes again.');
    expect(within(dialog).getByRole('button', { name: 'Clear all' })).toHaveAttribute('data-variant', 'primary');
    expect(button).toHaveTextContent('Inbox 2');
  });

  test('Clear all asks first, then empties the list and keeps the panel open', async () => {
    // given
    render(<Inbox />);
    const button = screen.getByRole('button', { name: /^Inbox/ });
    await userEvent.click(button);
    await userEvent.click(await screen.findByRole('button', { name: 'Clear all…' }));
    // when
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Clear all' }));
    // then
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(button).toHaveTextContent('Inbox 0');
    expect(screen.getByText('Nothing needs you')).toBeInTheDocument();
  });

  test('cancelling Clear all keeps the list', async () => {
    // given
    render(<Inbox />);
    const button = screen.getByRole('button', { name: /^Inbox/ });
    await userEvent.click(button);
    await userEvent.click(await screen.findByRole('button', { name: 'Clear all…' }));
    // when
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    // then
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(button).toHaveTextContent('Inbox 2');
  });

  test('Clear all is not shown when nothing needs Taylor', async () => {
    // given
    useMaple.setState({ statuses: {} });
    render(<Inbox />);
    // when
    await userEvent.click(screen.getByRole('button', { name: /^Inbox/ }));
    // then
    expect(await screen.findByText('Nothing needs you')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Clear all/ })).not.toBeInTheDocument();
  });

  test('a cleared tab returns after it works and stops again', async () => {
    // given
    render(<Inbox />);
    const button = screen.getByRole('button', { name: /^Inbox/ });
    await userEvent.click(button);
    await userEvent.click(await screen.findByRole('button', { name: 'Clear all…' }));
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Clear all' }));
    // when
    act(() => {
      useMaple.getState().setStatus(status('t2', 'working'));
      useMaple.getState().setStatus(status('t2', 'waiting'));
    });
    // then
    expect(button).toHaveTextContent('Inbox 1');
  });

  test('a seen tab stays out of the inbox when it restores to the same dot', () => {
    // given
    useMaple.setState({ seen: { t2: 'waiting', t3: 'ready' } });
    render(<Inbox />);
    // when
    act(() => {
      useMaple.getState().setStatus(status('t2', 'idle'));
      useMaple.getState().setStatus(status('t3', 'idle'));
      useMaple.getState().setStatus(status('t2', 'waiting'));
      useMaple.getState().setStatus(status('t3', 'ready'));
    });
    // then
    expect(screen.getByRole('button', { name: /^Inbox/ })).toHaveTextContent('Inbox 0');
  });

  test('clicking the button again closes the list', async () => {
    // given
    render(<Inbox />);
    const button = screen.getByRole('button', { name: /^Inbox/ });
    await userEvent.click(button);
    await screen.findByRole('list');
    // when
    await userEvent.click(button);
    // then
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  test.each([
    { name: 'clicking elsewhere in the app', leave: () => userEvent.click(document.body) },
    { name: 'leaving the window', leave: () => Promise.resolve(fireEvent.blur(window)) },
  ])('$name closes the list', async ({ leave }) => {
    // given
    render(<Inbox />);
    await userEvent.click(screen.getByRole('button', { name: /^Inbox/ }));
    await screen.findByRole('list');
    // when
    await leave();
    // then
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });

  test('clicking inside the panel keeps the list open', async () => {
    // given
    render(<Inbox />);
    await userEvent.click(screen.getByRole('button', { name: /^Inbox/ }));
    // when
    await userEvent.click(await screen.findByText('Ready: 3 pts'));
    // then
    expect(screen.getByRole('list')).toBeInTheDocument();
  });

  test('says nothing needs Taylor when there are no items', async () => {
    // given
    useMaple.setState({ statuses: {} });
    render(<Inbox />);
    // when
    await userEvent.click(screen.getByRole('button', { name: /^Inbox/ }));
    // then
    expect(await screen.findByText('Nothing needs you')).toBeInTheDocument();
  });
});
