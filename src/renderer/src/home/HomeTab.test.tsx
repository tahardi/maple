import type { MapleConfig } from '@shared/types/config/mapleConfig';
import type { Card } from '@shared/types/jira/card';
import type { TriageMark } from '@shared/types/jira/triageMark';
import type { QueueState } from '@shared/types/queue/queueState';
import type { TabState } from '@shared/types/tabs/tabState';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { useMaple } from '../store';
import { FAKE_CONFIG, fakeMaple } from '../testing/fakeMaple';
import { card, SPRINT } from '../testing/sprintFixture';
import { HomeTab } from './HomeTab';

vi.mock('../claude/ClaudePane', () => ({
  ClaudePane: ({ bar }: { bar?: ReactNode }) => <div data-testid="claude-pane">{bar}</div>,
}));

const tab = (id: string, cardKey: string): TabState => ({
  id,
  projectKey: 'DIG',
  kind: 'card',
  cardKey,
  sessionId: `s-${id}`,
  worktreePath: null,
  worktreePaths: [],
});

const WITH_DIG_46 = { ...SPRINT, cards: [...SPRINT.cards, card('DIG-46', 'To Do')] };

const READY = {
  ...SPRINT,
  cards: [
    card('DIG-41', 'To Do'),
    card('DIG-42', 'To Do', { blockedBy: [{ key: 'DIG-40', status: 'Done' }] }),
    card('DIG-43', 'To Do', { blockedBy: [{ key: 'DIG-45', status: 'In Review' }] }),
    card('DIG-44', 'To Do', { labels: ['needs-taylor'] }),
  ],
};

const avery = { accountId: 'a1', name: 'Avery' };
const blake = { accountId: 'b2', name: 'Blake' };

const SHARED = {
  ...SPRINT,
  cards: [
    card('DIG-41', 'To Do', { assignee: avery }),
    card('DIG-42', 'To Do', { assignee: blake }),
    card('DIG-43', 'In Progress', { assignee: blake }),
    card('DIG-40', 'Done', { assignee: avery }),
    card('DIG-39', 'Done', { assignee: blake }),
  ],
};

const BACKLOG = [{ epic: null, cards: [card('DIG-50', 'To Do'), card('DIG-51', 'In Progress')] }];

const BLOCKED_BACKLOG = [
  {
    epic: null,
    cards: [
      card('DIG-50', 'To Do'),
      card('DIG-51', 'To Do', { blockedBy: [{ key: 'DIG-40', status: 'In Progress' }] }),
    ],
  },
];

async function showBoard() {
  await userEvent.click(within(screen.getByRole('group', { name: 'View' })).getByRole('button', { name: 'Board' }));
}

async function showBacklog() {
  await userEvent.click(within(screen.getByRole('group', { name: 'View' })).getByRole('button', { name: 'Backlog' }));
  return screen.findByRole('region', { name: 'Backlog' });
}

const failedRead = () => Promise.resolve({ data: null, error: 'timed out', fetchedAt: null });

async function sendPlan(text: string) {
  const plan = await screen.findByRole('button', { name: 'Plan' });
  await waitFor(() => {
    expect(plan).toBeEnabled();
  });
  await userEvent.click(plan);
  await userEvent.type(screen.getByRole('textbox', { name: 'Direction' }), text);
  await userEvent.click(screen.getByRole('button', { name: 'Send plan' }));
}

async function showEveryStatus() {
  for (const status of ['In Progress', 'In Review', 'Done']) {
    await userEvent.click(screen.getByRole('checkbox', { name: status }));
  }
}

async function openBacklogCard(key: string) {
  await showBacklog();
  await userEvent.click(screen.getByRole('button', { name: new RegExp(`^${key}`) }));
}

function acceptSetup(
  jira: Partial<Window['maple']['jira']> = {},
  startCard = vi.fn<Window['maple']['tabs']['startCard']>(() => new Promise<TabState>(() => undefined)),
) {
  const { onBatch, emit } = batchEvents();
  const sprint = vi.fn(() => Promise.resolve({ data: SPRINT, error: null, fetchedAt: null }));
  const backlog = vi.fn(() => Promise.resolve({ data: BACKLOG, error: null, fetchedAt: null }));
  const moveToSprint = vi.fn(() => Promise.resolve());
  fakeMaple({ tabs: { startCard }, jira: { sprint, backlog, moveToSprint, ...jira }, session: { onBatch } });
  render(<HomeTab projectKey="DIG" />);
  return { sprint, backlog, moveToSprint, startCard, emit };
}

function triageSetup(overrides: Parameters<typeof fakeMaple>[0] = {}) {
  let emit: (mark: TriageMark) => void = () => undefined;
  const onTriage = (_projectKey: string, cb: (mark: TriageMark) => void) => {
    emit = cb;
    return vi.fn();
  };
  const sprint = vi.fn(() => Promise.resolve({ data: SPRINT, error: null, fetchedAt: null }));
  const backlog = vi.fn(() => Promise.resolve({ data: BACKLOG, error: null, fetchedAt: null }));
  const sendPrompt = vi.fn<Window['maple']['session']['sendPrompt']>();
  fakeMaple({ ...overrides, jira: { sprint, backlog, ...overrides.jira }, session: { onTriage, sendPrompt } });
  render(<HomeTab projectKey="DIG" />);
  return {
    sprint,
    backlog,
    sendPrompt,
    mark: (mark: TriageMark) => {
      const plan = /MAPLE-DROP: <key> \[(\w+)\]/.exec(sendPrompt.mock.lastCall?.[1] ?? '')?.[1];
      act(() => {
        emit({ ...mark, plan });
      });
    },
  };
}

async function createCard(summary: string) {
  await userEvent.click(screen.getByRole('button', { name: 'New card' }));
  await userEvent.keyboard(summary);
  const create = screen.getByRole('button', { name: 'Create card' });
  await waitFor(() => {
    expect(create).toBeEnabled();
  });
  await userEvent.click(create);
}

async function refineSetup(before: Card[], jira: Partial<Window['maple']['jira']> = {}) {
  let cards = before;
  const backlog = () => Promise.resolve({ data: [{ epic: null, cards }], error: null, fetchedAt: null });
  const moveToSprint = vi.fn(() => Promise.resolve());
  const { mark } = triageSetup({ jira: { backlog, moveToSprint, ...jira } });
  await waitFor(() => {
    expect(screen.getByRole('button', { name: 'Plan' })).toBeEnabled();
  });
  return {
    mark,
    moveToSprint,
    reload: (after: Card[]) => {
      cards = after;
      act(() => {
        window.dispatchEvent(new Event('focus'));
      });
    },
  };
}

function batchEvents() {
  let emit: (keys: string[]) => void = () => undefined;
  return {
    onBatch: (_projectKey: string, cb: (keys: string[]) => void) => {
      emit = cb;
      return vi.fn();
    },
    emit: (keys: string[]) => {
      act(() => {
        emit(keys);
      });
    },
  };
}

function renderReviewable(reviewCard: Window['maple']['tabs']['reviewCard']) {
  const activate = vi.fn();
  const sprint = { ...SPRINT, cards: [card('DIG-60', 'In Review', { assignee: blake })] };
  fakeMaple({
    tabs: { reviewCard },
    jira: {
      me: () => Promise.resolve('a1'),
      people: () => Promise.resolve({ data: [avery, blake], error: null, fetchedAt: null }),
      sprint: () => Promise.resolve({ data: sprint, error: null, fetchedAt: null }),
    },
  });
  useMaple.setState({ activate });
  render(<HomeTab projectKey="DIG" />);
  return { activate, reviewCard };
}

describe('HomeTab', () => {
  beforeEach(() => {
    localStorage.clear();
    useMaple.setState(useMaple.getInitialState(), true);
    useMaple.setState({ projectKey: 'DIG' });
  });

  test.each([
    { fetchedAt: '2026-10-17T14:02:00', want: 'Jira unreachable, last updated 14:02' },
    { fetchedAt: null, want: 'Jira unreachable' },
  ])('shows "$want" above the old data', async ({ fetchedAt, want }) => {
    // given
    fakeMaple({
      jira: { sprint: () => Promise.resolve({ data: SPRINT, error: 'fetching sprint: timed out', fetchedAt }) },
    });
    // when
    render(<HomeTab projectKey="DIG" />);
    // then
    const notice = await screen.findByText(want);
    expect(notice).toHaveAttribute('role', 'status');
    expect(notice).toHaveAttribute('data-tone', 'warning');
    expect(screen.getByRole('button', { name: /^DIG-44/ })).toBeInTheDocument();
  });

  test('shows Loading sprint… until the sprint arrives', async () => {
    // given
    let resolve: (value: Awaited<ReturnType<Window['maple']['jira']['sprint']>>) => void = () => undefined;
    fakeMaple({
      jira: {
        sprint: () =>
          new Promise((r) => {
            resolve = r;
          }),
      },
    });
    render(<HomeTab projectKey="DIG" />);
    // then
    expect(screen.getByRole('status')).toHaveTextContent('Loading sprint…');
    // when
    act(() => {
      resolve({ data: SPRINT, error: null, fetchedAt: null });
    });
    // then
    expect(await screen.findByRole('button', { name: /^DIG-41/ })).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  test('the Backlog view shows Loading backlog… until the backlog arrives', async () => {
    // given
    let resolve: (value: Awaited<ReturnType<Window['maple']['jira']['backlog']>>) => void = () => undefined;
    fakeMaple({
      jira: {
        sprint: () => Promise.resolve({ data: SPRINT, error: null, fetchedAt: null }),
        backlog: () =>
          new Promise((r) => {
            resolve = r;
          }),
      },
    });
    render(<HomeTab projectKey="DIG" />);
    await screen.findByRole('region', { name: 'To Do' });
    // when
    await userEvent.click(within(screen.getByRole('group', { name: 'View' })).getByRole('button', { name: 'Backlog' }));
    // then
    expect(screen.getByRole('status')).toHaveTextContent('Loading backlog…');
    // when
    act(() => {
      resolve({ data: BACKLOG, error: null, fetchedAt: null });
    });
    // then
    expect(await screen.findByRole('region', { name: 'Backlog' })).toBeInTheDocument();
    expect(screen.queryByText('Loading backlog…')).not.toBeInTheDocument();
  });

  test('the Backlog view shows a backlog error', async () => {
    // given
    fakeMaple({
      jira: {
        sprint: () => Promise.resolve({ data: SPRINT, error: null, fetchedAt: null }),
        backlog: () => Promise.resolve({ data: null, error: 'fetching backlog: timed out', fetchedAt: null }),
      },
    });
    render(<HomeTab projectKey="DIG" />);
    await screen.findByRole('region', { name: 'To Do' });
    // when
    await userEvent.click(within(screen.getByRole('group', { name: 'View' })).getByRole('button', { name: 'Backlog' }));
    // then
    const notice = await screen.findByText('fetching backlog: timed out');
    expect(notice).toHaveAttribute('data-tone', 'danger');
    expect(screen.queryByText('Loading backlog…')).not.toBeInTheDocument();
  });

  test('Board and Backlog swap the whole view', async () => {
    // given
    acceptSetup();
    await screen.findByRole('region', { name: 'To Do' });
    expect(screen.queryByRole('region', { name: 'Backlog' })).not.toBeInTheDocument();
    // when
    await showBacklog();
    // then
    const views = within(screen.getByRole('group', { name: 'View' }));
    expect(views.getByRole('button', { pressed: true })).toHaveTextContent('Backlog');
    expect(screen.queryByRole('region', { name: 'To Do' })).not.toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: 'Epics' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: SPRINT.name })).toBeInTheDocument();
    // when
    await showBoard();
    // then
    expect(views.getByRole('button', { pressed: true })).toHaveTextContent('Board');
    expect(screen.getByRole('region', { name: 'To Do' })).toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: 'Epics' })).not.toBeInTheDocument();
  });

  test('uses the saved planner width', async () => {
    // given
    fakeMaple();
    localStorage.setItem('maple.split.homePlanner', '55');
    // when
    render(<HomeTab projectKey="DIG" />);
    // then
    expect(await screen.findByTestId('planner')).toHaveStyle({ width: '55%' });
  });

  test('shows a resize handle between the board and the planner', async () => {
    // given
    fakeMaple();
    // when
    render(<HomeTab projectKey="DIG" />);
    // then
    const planner = await screen.findByTestId('planner');
    expect(planner.previousElementSibling).toBe(screen.getByRole('separator', { name: 'Resize planner' }));
  });

  test.each([
    { name: 'on', where: 'the sprint', status: 'In Review' as const, inSprint: true, enabled: true },
    { name: 'on', where: 'the backlog', status: 'To Do' as const, inSprint: false, enabled: true },
    { name: 'off', where: 'the sprint but Done', status: 'Done' as const, inSprint: true, enabled: false },
  ])('Refine is $name when the needs-refinement card is in $where', async ({ status, inSprint, enabled }) => {
    // given
    const marked = card('DIG-60', status, { labels: ['needs-refinement'] });
    const sprint = { ...SPRINT, cards: [card('DIG-41', 'To Do'), ...(inSprint ? [marked] : [])] };
    const groups = [{ epic: null, cards: [card('DIG-51', 'To Do'), ...(inSprint ? [] : [marked])] }];
    const backlog = vi.fn(() => Promise.resolve({ data: groups, error: null, fetchedAt: null }));
    fakeMaple({
      jira: { sprint: () => Promise.resolve({ data: sprint, error: null, fetchedAt: null }), backlog },
    });
    // when
    render(<HomeTab projectKey="DIG" />);
    await screen.findByTestId('claude-pane');
    await screen.findByRole('button', { name: /^DIG-41/ });
    // then
    await waitFor(() => {
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Refine' }).disabled).toBe(!enabled);
    });
  });

  test('a backlog error shows nothing extra', async () => {
    // given
    const backlog = vi.fn(() => Promise.resolve({ data: null, error: 'fetching backlog: timed out', fetchedAt: null }));
    fakeMaple({
      jira: {
        sprint: () => Promise.resolve({ data: SPRINT, error: null, fetchedAt: null }),
        backlog,
      },
    });
    // when
    render(<HomeTab projectKey="DIG" />);
    // then
    await waitFor(() => {
      expect(backlog).toHaveBeenCalled();
    });
    expect(screen.queryByText(/^Backlog \(/)).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  test('shows No active sprint', async () => {
    // given
    fakeMaple({
      jira: { sprint: () => Promise.resolve({ data: null, error: null, fetchedAt: '2026-10-17T14:02:00' }) },
    });
    // when
    render(<HomeTab projectKey="DIG" />);
    // then
    expect(await screen.findByText('No active sprint')).toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  test('an error with no data shows only the banner', async () => {
    // given
    fakeMaple({
      jira: { sprint: () => Promise.resolve({ data: null, error: 'fetching sprint: timed out', fetchedAt: null }) },
    });
    // when
    render(<HomeTab projectKey="DIG" />);
    // then
    expect(await screen.findByText('Jira unreachable')).toHaveAttribute('role', 'status');
    expect(screen.queryByText('No active sprint')).not.toBeInTheDocument();
    expect(screen.queryByText('Loading sprint…')).not.toBeInTheDocument();
  });

  test('Start starts the card and activates its new tab', async () => {
    // given
    const startCard = vi.fn(() => Promise.resolve(tab('t9', 'DIG-41')));
    const activate = vi.fn();
    fakeMaple({
      tabs: { startCard },
      jira: { sprint: () => Promise.resolve({ data: SPRINT, error: null, fetchedAt: null }) },
    });
    useMaple.setState({ activate });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('button', { name: /^DIG-41/ }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Start' }));
    // then
    expect(startCard).toHaveBeenCalledWith('DIG', 'DIG-41');
    await waitFor(() => {
      expect(activate).toHaveBeenCalledWith('t9');
    });
  });

  test('Start reads Starting… until the card starts', async () => {
    // given
    let finish: (t: TabState) => void = () => undefined;
    const startCard = vi.fn(
      () =>
        new Promise<TabState>((resolve) => {
          finish = resolve;
        }),
    );
    fakeMaple({
      tabs: { startCard },
      jira: { sprint: () => Promise.resolve({ data: SPRINT, error: null, fetchedAt: null }) },
    });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('button', { name: /^DIG-41/ }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Start' }));
    // then
    expect(screen.getByRole('button', { name: 'Starting…' })).toBeDisabled();
    // when
    await act(async () => {
      finish(tab('t9', 'DIG-41'));
      await Promise.resolve();
    });
    // then
    expect(screen.getByRole('button', { name: 'Start' })).toBeEnabled();
  });

  test('a card keeps its busy label when another card finishes first', async () => {
    // given
    const pending = new Map<string, (t: TabState) => void>();
    const startCard = vi.fn(
      (_projectKey: string, cardKey: string) =>
        new Promise<TabState>((resolve) => {
          pending.set(cardKey, resolve);
        }),
    );
    fakeMaple({
      tabs: { startCard },
      jira: { sprint: () => Promise.resolve({ data: WITH_DIG_46, error: null, fetchedAt: null }) },
    });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('button', { name: /^DIG-41/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Start' }));
    await userEvent.click(screen.getByRole('button', { name: /^DIG-46/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Start' }));
    // when
    await act(async () => {
      pending.get('DIG-41')?.(tab('t-DIG-41', 'DIG-41'));
      await Promise.resolve();
    });
    // then
    expect(screen.getByRole('button', { name: 'Starting…' })).toBeDisabled();
  });

  test('a failed Start brings back Start', async () => {
    // given
    const startCard = vi.fn(() => Promise.reject(new Error('creating worktree: exists')));
    fakeMaple({
      tabs: { startCard },
      jira: { sprint: () => Promise.resolve({ data: SPRINT, error: null, fetchedAt: null }) },
    });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('button', { name: /^DIG-41/ }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Start' }));
    // then
    await screen.findByRole('alert');
    expect(screen.getByRole('button', { name: 'Start' })).toBeEnabled();
  });

  test('Start N selected reads Starting… until every card has started', async () => {
    // given
    const { onBatch, emit } = batchEvents();
    const pending: ((t: TabState) => void)[] = [];
    const startCard = vi.fn(
      (_projectKey: string, cardKey: string) =>
        new Promise<TabState>((resolve) => {
          pending.push(() => {
            resolve(tab(`t-${cardKey}`, cardKey));
          });
        }),
    );
    fakeMaple({
      tabs: { startCard },
      jira: { sprint: () => Promise.resolve({ data: WITH_DIG_46, error: null, fetchedAt: null }) },
      session: { onBatch },
    });
    render(<HomeTab projectKey="DIG" />);
    await screen.findByTestId('claude-pane');
    emit(['DIG-41', 'DIG-46']);
    // when
    await userEvent.click(await screen.findByRole('button', { name: 'Start 2 selected' }));
    await act(async () => {
      pending[0](tab('t-DIG-41', 'DIG-41'));
      await Promise.resolve();
    });
    // then
    await waitFor(() => {
      expect(startCard).toHaveBeenCalledTimes(2);
    });
    expect(screen.getByRole('button', { name: 'Starting…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Start DIG-46' })).toHaveTextContent(/^Starting…$/);
    expect(screen.getByRole('button', { name: 'Start DIG-46' })).toBeDisabled();
    // when
    await act(async () => {
      pending[1](tab('t-DIG-46', 'DIG-46'));
      await Promise.resolve();
    });
    // then
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Starting…' })).not.toBeInTheDocument();
    });
  });

  test('a tile Start starts the card and activates its new tab', async () => {
    // given
    const startCard = vi.fn(() => Promise.resolve(tab('t9', 'DIG-41')));
    const activate = vi.fn();
    fakeMaple({
      tabs: { startCard },
      jira: { sprint: () => Promise.resolve({ data: SPRINT, error: null, fetchedAt: null }) },
    });
    useMaple.setState({ activate });
    render(<HomeTab projectKey="DIG" />);
    // when
    await userEvent.click(await screen.findByRole('button', { name: 'Start DIG-41' }));
    // then
    expect(startCard).toHaveBeenCalledWith('DIG', 'DIG-41');
    await waitFor(() => {
      expect(activate).toHaveBeenCalledWith('t9');
    });
  });

  test('a failed tile Start shows the error under the planner and leaves the selection alone', async () => {
    // given
    const startCard = vi.fn(() => Promise.reject(new Error('creating worktree: exists')));
    fakeMaple({
      tabs: { startCard },
      jira: { sprint: () => Promise.resolve({ data: WITH_DIG_46, error: null, fetchedAt: null }) },
    });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select DIG-46' }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Start DIG-41' }));
    // then
    const alerts = await screen.findAllByRole('alert');
    expect(alerts.map((a) => a.textContent)).toEqual(['starting DIG-41: creating worktree: exists']);
    expect(within(screen.getByTestId('planner')).getByRole('alert')).toBe(alerts[0]);
    expect(screen.getByRole('button', { name: 'Start 1 selected' })).toBeInTheDocument();
  });

  test('a failed details Start shows the error in the same place', async () => {
    // given
    const startCard = vi.fn(() => Promise.reject(new Error('creating worktree: exists')));
    fakeMaple({
      tabs: { startCard },
      jira: { sprint: () => Promise.resolve({ data: SPRINT, error: null, fetchedAt: null }) },
    });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('button', { name: /^DIG-41/ }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Start' }));
    // then
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(/^starting DIG-41: creating worktree: exists$/);
    expect(within(screen.getByTestId('planner')).getByRole('alert')).toBe(alert);
    expect(within(screen.getByRole('complementary')).queryByRole('alert')).not.toBeInTheDocument();
  });

  test('Open opens the card and activates its tab', async () => {
    // given
    const openCard = vi.fn(() => Promise.resolve(tab('t8', 'DIG-44')));
    const activate = vi.fn();
    fakeMaple({
      tabs: { openCard },
      jira: { sprint: () => Promise.resolve({ data: SPRINT, error: null, fetchedAt: null }) },
    });
    useMaple.setState({ activate });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('button', { name: /^DIG-44/ }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    // then
    expect(openCard).toHaveBeenCalledWith('DIG', 'DIG-44');
    await waitFor(() => {
      expect(activate).toHaveBeenCalledWith('t8');
    });
  });

  test('a failed Start shows the error until the next start', async () => {
    // given
    const startCard = vi
      .fn()
      .mockRejectedValueOnce(
        new Error("Error invoking remote method 'tabs:startCard': Error: creating worktree: exists"),
      )
      .mockResolvedValue(tab('t9', 'DIG-41'));
    fakeMaple({
      tabs: { startCard },
      jira: { sprint: () => Promise.resolve({ data: SPRINT, error: null, fetchedAt: null }) },
    });
    useMaple.setState({ activate: vi.fn() });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('button', { name: /^DIG-41/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/^starting DIG-41: creating worktree: exists$/);
    await userEvent.click(screen.getByRole('button', { name: /^DIG-44/ }));
    expect(screen.getByRole('alert')).toBeInTheDocument();
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Start DIG-41' }));
    // then
    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  test.each([
    { name: 'IPC prefix', reason: new Error("Error invoking remote method 'tabs:startCard': Error: x"), want: 'x' },
    {
      name: 'IPC prefix without Error:',
      reason: new Error("Error invoking remote method 'tabs:startCard': x"),
      want: 'x',
    },
    { name: 'plain Error', reason: new Error('starting card: x'), want: 'starting card: x' },
  ])('a Start rejected with $name shows "$want"', async ({ reason, want }) => {
    // given
    fakeMaple({
      tabs: { startCard: () => Promise.reject(reason) },
      jira: { sprint: () => Promise.resolve({ data: SPRINT, error: null, fetchedAt: null }) },
    });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('button', { name: /^DIG-41/ }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Start' }));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent(new RegExp(`^starting DIG-41: ${want}$`));
  });

  test('a successful Open clears an earlier error', async () => {
    // given
    const openCard = vi
      .fn()
      .mockRejectedValueOnce(new Error('opening card: no worktree'))
      .mockResolvedValue(tab('t8', 'DIG-44'));
    fakeMaple({
      tabs: { openCard },
      jira: { sprint: () => Promise.resolve({ data: SPRINT, error: null, fetchedAt: null }) },
    });
    useMaple.setState({ activate: vi.fn() });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('button', { name: /^DIG-44/ }));
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    const alert = await within(screen.getByTestId('planner')).findByRole('alert');
    expect(alert).toHaveTextContent('opening card: no worktree');
    expect(within(screen.getByRole('complementary')).queryByRole('alert')).not.toBeInTheDocument();
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Open' }));
    // then
    await waitFor(() => {
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  test('Close hides the card detail', async () => {
    // given
    fakeMaple({ jira: { sprint: () => Promise.resolve({ data: SPRINT, error: null, fetchedAt: null }) } });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('button', { name: /^DIG-44/ }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Close details' }));
    // then
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  test('opens card details over the board area', async () => {
    // given
    fakeMaple({ jira: { sprint: () => Promise.resolve({ data: SPRINT, error: null, fetchedAt: null }) } });
    render(<HomeTab projectKey="DIG" />);
    // when
    await userEvent.click(await screen.findByRole('button', { name: /^DIG-44/ }));
    // then
    expect(within(screen.getByTestId('board-area')).getByRole('complementary')).toBeInTheDocument();
  });

  test('Escape closes the card details', async () => {
    // given
    fakeMaple({ jira: { sprint: () => Promise.resolve({ data: SPRINT, error: null, fetchedAt: null }) } });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('button', { name: /^DIG-44/ }));
    // when
    await userEvent.keyboard('{Escape}');
    // then
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  test('a click on the board outside the details closes them', async () => {
    // given
    fakeMaple({ jira: { sprint: () => Promise.resolve({ data: SPRINT, error: null, fetchedAt: null }) } });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('button', { name: /^DIG-44/ }));
    // when
    await userEvent.click(screen.getByRole('heading', { name: 'DIG Sprint 3' }));
    // then
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
  });

  test('a click inside the details keeps them open', async () => {
    // given
    fakeMaple({ jira: { sprint: () => Promise.resolve({ data: SPRINT, error: null, fetchedAt: null }) } });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('button', { name: /^DIG-44/ }));
    // when
    await userEvent.click(screen.getByRole('heading', { name: 'DIG-44 Summary of DIG-44' }));
    // then
    expect(screen.getByRole('complementary')).toBeInTheDocument();
  });

  test('clicking another tile swaps the details to that card', async () => {
    // given
    fakeMaple({ jira: { sprint: () => Promise.resolve({ data: SPRINT, error: null, fetchedAt: null }) } });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('button', { name: /^DIG-44/ }));
    // when
    await userEvent.click(screen.getByRole('button', { name: /^DIG-45/ }));
    // then
    expect(screen.getAllByRole('complementary')).toHaveLength(1);
    expect(within(screen.getByRole('complementary')).getByRole('heading', { level: 3 })).toHaveTextContent(
      'DIG-45 Summary of DIG-45',
    );
  });

  test('Escape with the Add to sprint confirm open closes only the confirm', async () => {
    // given
    acceptSetup();
    await openBacklogCard('DIG-50');
    await userEvent.click(screen.getByRole('button', { name: 'Add to sprint…' }));
    // when
    await userEvent.keyboard('{Escape}');
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    // then
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('complementary')).toBeInTheDocument();
  });

  test('a click in the planner keeps the details open', async () => {
    // given
    fakeMaple({ jira: { sprint: () => Promise.resolve({ data: SPRINT, error: null, fetchedAt: null }) } });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('button', { name: /^DIG-44/ }));
    // when
    await userEvent.click(screen.getByTestId('planner'));
    // then
    expect(screen.getByRole('complementary')).toBeInTheDocument();
  });

  test('Escape with the Accept confirm open closes only the confirm', async () => {
    // given
    const { emit } = acceptSetup();
    await showBacklog();
    await showEveryStatus();
    await userEvent.click(screen.getByRole('button', { name: /^DIG-44/ }));
    emit(['DIG-50']);
    await userEvent.click(await screen.findByRole('button', { name: 'Add 1 to sprint…' }));
    // when
    await userEvent.keyboard('{Escape}');
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }));
    // then
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('complementary')).toBeInTheDocument();
  });

  test('the card detail follows a refreshed sprint', async () => {
    // given
    const moved = {
      ...SPRINT,
      cards: SPRINT.cards.map((c) => (c.key === 'DIG-41' ? { ...c, status: 'Done' as const } : c)),
    };
    const sprint = vi
      .fn()
      .mockResolvedValueOnce({ data: SPRINT, error: null, fetchedAt: null })
      .mockResolvedValue({ data: moved, error: null, fetchedAt: null });
    fakeMaple({ jira: { sprint } });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('button', { name: /^DIG-41/ }));
    expect(screen.getByRole('button', { name: 'Start' })).toBeInTheDocument();
    // when
    window.dispatchEvent(new Event('focus'));
    // then
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Start' })).not.toBeInTheDocument();
    });
    expect(screen.getByRole('complementary')).toHaveTextContent('Done');
  });

  test('Go to tab activates the existing tab', async () => {
    // given
    const activate = vi.fn();
    fakeMaple({ jira: { sprint: () => Promise.resolve({ data: SPRINT, error: null, fetchedAt: null }) } });
    useMaple.setState({ activate, tabs: [tab('t1', 'DIG-44')] });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('button', { name: /^DIG-44/ }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Go to tab' }));
    // then
    expect(activate).toHaveBeenCalledWith('t1');
  });

  test('a batch highlights only keys in To Do', async () => {
    // given
    let emit: (keys: string[]) => void = () => undefined;
    const sprint = { ...SPRINT, cards: [...SPRINT.cards, card('DIG-46', 'To Do')] };
    fakeMaple({
      jira: { sprint: () => Promise.resolve({ data: sprint, error: null, fetchedAt: null }) },
      session: {
        onBatch: (_projectKey, cb) => {
          emit = cb;
          return vi.fn();
        },
      },
    });
    render(<HomeTab projectKey="DIG" />);
    await screen.findByTestId('claude-pane');
    // when
    act(() => {
      emit(['DIG-46', 'DIG-44', 'DIG-99', 'DIG-41']);
    });
    // then
    expect(await screen.findByRole('button', { name: 'Start 2 selected' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^DIG-46/ })).toHaveAttribute('data-highlighted', 'true');
    expect(screen.getByRole('button', { name: /^DIG-41/ })).toHaveAttribute('data-highlighted', 'true');
    expect(screen.getByRole('button', { name: /^DIG-44/ })).not.toHaveAttribute('data-highlighted', 'true');
  });

  test('Start starts batch cards in board order and activates the first new tab', async () => {
    // given
    let emit: (keys: string[]) => void = () => undefined;
    const sprint = { ...SPRINT, cards: [...SPRINT.cards, card('DIG-46', 'To Do')] };
    const started: string[] = [];
    const startCard = vi.fn((_projectKey: string, cardKey: string) => {
      started.push(cardKey);
      return Promise.resolve(tab(`t-${cardKey}`, cardKey));
    });
    const activate = vi.fn();
    fakeMaple({
      tabs: { startCard },
      jira: { sprint: () => Promise.resolve({ data: sprint, error: null, fetchedAt: null }) },
      session: {
        onBatch: (_projectKey, cb) => {
          emit = cb;
          return vi.fn();
        },
      },
    });
    useMaple.setState({ activate });
    render(<HomeTab projectKey="DIG" />);
    await screen.findByTestId('claude-pane');
    act(() => {
      emit(['DIG-46', 'DIG-41']);
    });
    // when
    await userEvent.click(await screen.findByRole('button', { name: 'Start 2 selected' }));
    // then
    await waitFor(() => {
      expect(activate).toHaveBeenCalledWith('t-DIG-41');
    });
    expect(started).toEqual(['DIG-41', 'DIG-46']);
    expect(activate).toHaveBeenCalledTimes(1);
  });

  test('Send plan clears the highlight', async () => {
    // given
    const { onBatch, emit } = batchEvents();
    fakeMaple({
      jira: { sprint: () => Promise.resolve({ data: WITH_DIG_46, error: null, fetchedAt: null }) },
      session: { onBatch },
    });
    render(<HomeTab projectKey="DIG" />);
    await screen.findByTestId('claude-pane');
    emit(['DIG-46']);
    expect(await screen.findByRole('button', { name: /^DIG-46/ })).toHaveAttribute('data-highlighted', 'true');
    // when
    await sendPlan('Vault first');
    // then
    expect(screen.getByRole('button', { name: /^DIG-46/ })).not.toHaveAttribute('data-highlighted');
    expect(screen.queryByRole('button', { name: /^Start \d+ selected$/ })).not.toBeInTheDocument();
  });

  test('a batch with no To Do keys shows Nothing to start', async () => {
    // given
    const { onBatch, emit } = batchEvents();
    fakeMaple({
      jira: { sprint: () => Promise.resolve({ data: SPRINT, error: null, fetchedAt: null }) },
      session: { onBatch },
    });
    render(<HomeTab projectKey="DIG" />);
    await screen.findByTestId('claude-pane');
    // when
    emit(['DIG-44', 'DIG-99']);
    // then
    expect(await screen.findByText('Nothing to start right now')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Start \d+ selected$/ })).not.toBeInTheDocument();
  });

  test('Start waits for each card before starting the next', async () => {
    // given
    const { onBatch, emit } = batchEvents();
    let finish: () => void = () => undefined;
    const startCard = vi
      .fn()
      .mockReturnValueOnce(
        new Promise<TabState>((resolve) => {
          finish = () => {
            resolve(tab('t-DIG-41', 'DIG-41'));
          };
        }),
      )
      .mockResolvedValue(tab('t-DIG-46', 'DIG-46'));
    fakeMaple({
      tabs: { startCard },
      jira: { sprint: () => Promise.resolve({ data: WITH_DIG_46, error: null, fetchedAt: null }) },
      session: { onBatch },
    });
    render(<HomeTab projectKey="DIG" />);
    await screen.findByTestId('claude-pane');
    emit(['DIG-46', 'DIG-41']);
    // when
    await userEvent.click(await screen.findByRole('button', { name: 'Start 2 selected' }));
    // then
    expect(startCard).toHaveBeenCalledTimes(1);
    act(() => {
      finish();
    });
    await waitFor(() => {
      expect(startCard).toHaveBeenCalledTimes(2);
    });
    expect(startCard).toHaveBeenLastCalledWith('DIG', 'DIG-46');
  });

  test('a card that leaves To Do after a refresh drops out of the selection', async () => {
    // given
    const { onBatch, emit } = batchEvents();
    const moved = {
      ...WITH_DIG_46,
      cards: WITH_DIG_46.cards.map((c) => (c.key === 'DIG-46' ? { ...c, status: 'In Progress' as const } : c)),
    };
    const sprint = vi
      .fn()
      .mockResolvedValueOnce({ data: WITH_DIG_46, error: null, fetchedAt: null })
      .mockResolvedValue({ data: moved, error: null, fetchedAt: null });
    fakeMaple({ jira: { sprint }, session: { onBatch } });
    render(<HomeTab projectKey="DIG" />);
    await screen.findByTestId('claude-pane');
    emit(['DIG-46', 'DIG-41']);
    expect(await screen.findByRole('button', { name: 'Start 2 selected' })).toBeInTheDocument();
    // when
    window.dispatchEvent(new Event('focus'));
    // then
    expect(await screen.findByRole('button', { name: 'Start 1 selected' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^DIG-46/ })).not.toHaveAttribute('data-highlighted');
  });

  test('a queued Start activates no tab', async () => {
    // given
    const startCard = vi.fn(() => Promise.resolve(null));
    const activate = vi.fn();
    fakeMaple({
      tabs: { startCard },
      jira: { sprint: () => Promise.resolve({ data: SPRINT, error: null, fetchedAt: null }) },
    });
    useMaple.setState({ activate });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('button', { name: /^DIG-41/ }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Start' }));
    // then
    await waitFor(() => {
      expect(startCard).toHaveBeenCalledWith('DIG', 'DIG-41');
    });
    expect(activate).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test('a batch Start activates the first card that started and skips queued ones', async () => {
    // given
    const startCard = vi.fn<Window['maple']['tabs']['startCard']>((_projectKey, cardKey) =>
      Promise.resolve(cardKey === 'DIG-41' ? null : tab(`t-${cardKey}`, cardKey)),
    );
    const activate = vi.fn();
    fakeMaple({
      tabs: { startCard },
      jira: { sprint: () => Promise.resolve({ data: READY, error: null, fetchedAt: null }) },
    });
    useMaple.setState({ activate });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Select ready (2)' }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Start 2 selected' }));
    // then
    await waitFor(() => {
      expect(startCard).toHaveBeenCalledTimes(2);
    });
    await waitFor(() => {
      expect(activate).toHaveBeenCalledWith('t-DIG-42');
    });
    expect(activate).toHaveBeenCalledTimes(1);
  });

  test('Select ready skips queued cards', async () => {
    // given
    const queue = {
      cards: [{ projectKey: 'DIG', cardKey: 'DIG-41' }],
      working: 4,
      limit: 4,
      waitingFor: 'room' as const,
      gapSeconds: 90,
      failure: null,
    };
    fakeMaple({
      tabs: { startQueue: () => Promise.resolve(queue) },
      jira: { sprint: () => Promise.resolve({ data: READY, error: null, fetchedAt: null }) },
    });
    render(<HomeTab projectKey="DIG" />);
    await screen.findByText('Queued #1');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Select ready (1)' }));
    // then
    expect(screen.getByRole('button', { name: /^DIG-41/ })).not.toHaveAttribute('data-highlighted');
    expect(screen.getByRole('button', { name: /^DIG-42/ })).toHaveAttribute('data-highlighted', 'true');
  });

  test('Select ready selects the ready cards', async () => {
    // given
    fakeMaple({ jira: { sprint: () => Promise.resolve({ data: READY, error: null, fetchedAt: null }) } });
    render(<HomeTab projectKey="DIG" />);
    // when
    await userEvent.click(await screen.findByRole('button', { name: 'Select ready (2)' }));
    // then
    expect(screen.getByRole('button', { name: /^DIG-41/ })).toHaveAttribute('data-highlighted', 'true');
    expect(screen.getByRole('button', { name: /^DIG-42/ })).toHaveAttribute('data-highlighted', 'true');
    expect(screen.getByRole('button', { name: /^DIG-43/ })).not.toHaveAttribute('data-highlighted');
    expect(screen.getByRole('button', { name: /^DIG-44/ })).not.toHaveAttribute('data-highlighted');
    expect(screen.getByRole('button', { name: 'Start 2 selected' })).toBeInTheDocument();
  });

  test('Start starts the selected cards in board order and activates the first', async () => {
    // given
    const startCard = vi.fn<Window['maple']['tabs']['startCard']>((_projectKey, cardKey) =>
      Promise.resolve(tab(`t-${cardKey}`, cardKey)),
    );
    const activate = vi.fn();
    fakeMaple({
      tabs: { startCard },
      jira: { sprint: () => Promise.resolve({ data: READY, error: null, fetchedAt: null }) },
    });
    useMaple.setState({ activate });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select DIG-42' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select DIG-41' }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Start 2 selected' }));
    // then
    await waitFor(() => {
      expect(activate).toHaveBeenCalledWith('t-DIG-41');
    });
    expect(startCard.mock.calls).toEqual([
      ['DIG', 'DIG-41'],
      ['DIG', 'DIG-42'],
    ]);
    expect(activate).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('button', { name: /^Start \d+ selected$/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^DIG-41/ })).not.toHaveAttribute('data-highlighted');
  });

  test('a failed start stops and keeps the rest selected', async () => {
    // given
    const startCard = vi.fn(() =>
      Promise.reject(new Error("Error invoking remote method 'tabs:startCard': Error: creating worktree: exists")),
    );
    const activate = vi.fn();
    fakeMaple({
      tabs: { startCard },
      jira: { sprint: () => Promise.resolve({ data: READY, error: null, fetchedAt: null }) },
    });
    useMaple.setState({ activate });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Select ready (2)' }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Start 2 selected' }));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent(/^starting DIG-41: creating worktree: exists$/);
    expect(startCard).toHaveBeenCalledTimes(1);
    expect(activate).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /^DIG-41/ })).toHaveAttribute('data-highlighted', 'true');
    expect(screen.getByRole('button', { name: /^DIG-42/ })).toHaveAttribute('data-highlighted', 'true');
  });

  test('a batch event replaces the selection', async () => {
    // given
    const { onBatch, emit } = batchEvents();
    fakeMaple({
      jira: { sprint: () => Promise.resolve({ data: READY, error: null, fetchedAt: null }) },
      session: { onBatch },
    });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select DIG-42' }));
    // when
    emit(['DIG-41', 'DIG-99']);
    // then
    expect(screen.getByRole('button', { name: /^DIG-41/ })).toHaveAttribute('data-highlighted', 'true');
    expect(screen.getByRole('button', { name: /^DIG-42/ })).not.toHaveAttribute('data-highlighted');
    expect(screen.getByRole('button', { name: 'Start 1 selected' })).toBeInTheDocument();
  });

  test('clicking Select ready again clears the selection', async () => {
    // given
    fakeMaple({ jira: { sprint: () => Promise.resolve({ data: READY, error: null, fetchedAt: null }) } });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select DIG-43' }));
    await userEvent.click(screen.getByRole('button', { name: 'Select ready (2)' }));
    expect(screen.getByRole('button', { name: 'Start 3 selected' })).toBeInTheDocument();
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Select ready (2)' }));
    // then
    expect(screen.queryByRole('button', { name: /^Start \d+ selected$/ })).not.toBeInTheDocument();
    expect(screen.getAllByRole('checkbox').filter((c) => (c as HTMLInputElement).checked)).toEqual([]);
  });

  test('unticking a card removes it from the selection', async () => {
    // given
    fakeMaple({ jira: { sprint: () => Promise.resolve({ data: READY, error: null, fetchedAt: null }) } });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Select ready (2)' }));
    // when
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select DIG-41' }));
    // then
    expect(screen.getByRole('button', { name: /^DIG-41/ })).not.toHaveAttribute('data-highlighted');
    expect(screen.getByRole('button', { name: 'Start 1 selected' })).toBeInTheDocument();
  });

  test('a failure after the first start keeps only the unstarted cards selected', async () => {
    // given
    const startCard = vi
      .fn()
      .mockResolvedValueOnce(tab('t-DIG-41', 'DIG-41'))
      .mockRejectedValueOnce(new Error('starting card: boom'));
    fakeMaple({
      tabs: { startCard },
      jira: { sprint: () => Promise.resolve({ data: READY, error: null, fetchedAt: null }) },
    });
    useMaple.setState({ activate: vi.fn() });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Select ready (2)' }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Start 2 selected' }));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent(/^starting DIG-42: starting card: boom$/);
    expect(screen.getByRole('button', { name: /^DIG-41/ })).not.toHaveAttribute('data-highlighted');
    expect(screen.getByRole('button', { name: /^DIG-42/ })).toHaveAttribute('data-highlighted', 'true');
  });

  test('Clear empties the selection and hides the failure', async () => {
    // given
    fakeMaple({
      tabs: { startCard: () => Promise.reject(new Error('starting card: boom')) },
      jira: { sprint: () => Promise.resolve({ data: READY, error: null, fetchedAt: null }) },
    });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Select ready (2)' }));
    await userEvent.click(screen.getByRole('button', { name: 'Start 2 selected' }));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
    // then
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Start \d+ selected$/ })).not.toBeInTheDocument();
  });

  test('a batch highlights backlog keys and offers Accept 1', async () => {
    // given
    const { emit } = acceptSetup();
    await screen.findByTestId('claude-pane');
    await showBacklog();
    await showEveryStatus();
    // when
    emit(['DIG-41', 'DIG-50', 'DIG-51', 'DIG-99']);
    // then
    expect(await screen.findByRole('button', { name: 'Start 1 selected' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add 1 to sprint…' })).toBeInTheDocument();
    expect(screen.getByText('DIG-50').closest('li')).toHaveAttribute('data-highlighted', 'true');
    expect(screen.getByText('DIG-51').closest('li')).not.toHaveAttribute('data-highlighted');
  });

  test('Accept shows the cards and moves them only after confirming', async () => {
    // given
    const { emit, moveToSprint, sprint, backlog } = acceptSetup();
    await screen.findByTestId('claude-pane');
    await showBacklog();
    emit(['DIG-41', 'DIG-50', 'DIG-99']);
    await userEvent.click(await screen.findByRole('button', { name: 'Add 1 to sprint…' }));
    expect(screen.getByRole('dialog', { name: 'Add cards to the sprint?' })).toHaveTextContent(
      'DIG-50 Summary of DIG-50',
    );
    expect(moveToSprint).not.toHaveBeenCalled();
    const sprintLoads = sprint.mock.calls.length;
    const backlogLoads = backlog.mock.calls.length;
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Add to sprint' }));
    // then
    expect(moveToSprint).toHaveBeenCalledWith(SPRINT.id, ['DIG-50']);
    await waitFor(() => {
      expect(sprint.mock.calls.length).toBeGreaterThan(sprintLoads);
    });
    expect(backlog.mock.calls.length).toBeGreaterThan(backlogLoads);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test.each([
    { label: 'Add 1 to sprint…', title: 'Add cards to the sprint?', busyLabel: 'Adding…', confirm: 'Add to sprint' },
    {
      label: 'Add 1 and start…',
      title: 'Add cards to the sprint and start them?',
      busyLabel: 'Starting…',
      confirm: 'Add and start',
    },
  ])('$label reads $busyLabel after confirming until it settles', async ({ label, title, busyLabel, confirm }) => {
    // given
    let finish: () => void = () => undefined;
    const moveToSprint = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const startCard = vi.fn(() => Promise.resolve(null));
    const { emit } = acceptSetup({ moveToSprint }, startCard);
    await screen.findByTestId('claude-pane');
    await showBacklog();
    emit(['DIG-50']);
    await userEvent.click(await screen.findByRole('button', { name: label }));
    expect(screen.getByRole('dialog', { name: title })).toBeInTheDocument();
    // when
    await userEvent.click(screen.getByRole('button', { name: confirm }));
    // then
    expect(screen.getByRole('button', { name: busyLabel })).toBeDisabled();
    // when
    await act(async () => {
      finish();
      await Promise.resolve();
    });
    // then
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: busyLabel })).not.toBeInTheDocument();
    });
  });

  test('Cancel closes the dialog without touching Jira', async () => {
    // given
    const { emit, moveToSprint } = acceptSetup();
    await screen.findByTestId('claude-pane');
    await showBacklog();
    emit(['DIG-50']);
    await userEvent.click(await screen.findByRole('button', { name: 'Add 1 to sprint…' }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    // then
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(moveToSprint).not.toHaveBeenCalled();
  });

  test('Accept and start all moves then starts the selected sprint cards and the accepted cards in order', async () => {
    // given
    let moved: () => void = () => undefined;
    const moveToSprint = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          moved = resolve;
        }),
    );
    const startCard = vi.fn<Window['maple']['tabs']['startCard']>((_projectKey, cardKey) =>
      Promise.resolve(tab(`t-${cardKey}`, cardKey)),
    );
    const { emit } = acceptSetup({ moveToSprint }, startCard);
    await screen.findByTestId('claude-pane');
    await showBacklog();
    emit(['DIG-41', 'DIG-50']);
    await userEvent.click(await screen.findByRole('button', { name: 'Add 1 and start…' }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Add and start' }));
    // then
    expect(moveToSprint).toHaveBeenCalledWith(SPRINT.id, ['DIG-50']);
    expect(startCard).not.toHaveBeenCalled();
    act(() => {
      moved();
    });
    await waitFor(() => {
      expect(startCard).toHaveBeenCalledTimes(2);
    });
    expect(startCard.mock.calls.map(([, key]) => key)).toEqual(['DIG-41', 'DIG-50']);
  });

  test('a failed move shows the error and starts nothing', async () => {
    // given
    const moveToSprint = vi.fn(() =>
      Promise.reject(
        new Error("Error invoking remote method 'jira:moveToSprint': Error: moving cards to sprint: Jira returned 400"),
      ),
    );
    const { emit, startCard } = acceptSetup({ moveToSprint });
    await screen.findByTestId('claude-pane');
    await showBacklog();
    emit(['DIG-41', 'DIG-50']);
    await userEvent.click(await screen.findByRole('button', { name: 'Add 1 and start…' }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Add and start' }));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent(/^moving cards to sprint: Jira returned 400$/);
    expect(startCard).not.toHaveBeenCalled();
  });

  test('Send plan clears the backlog highlight and the Accept buttons', async () => {
    // given
    const { emit } = acceptSetup();
    await screen.findByTestId('claude-pane');
    await showBacklog();
    emit(['DIG-50']);
    expect(await screen.findByRole('button', { name: 'Add 1 to sprint…' })).toBeInTheDocument();
    // when
    await sendPlan('Vault first');
    // then
    expect(screen.queryByRole('button', { name: /^Add \d+ (to sprint|and start)…$/ })).not.toBeInTheDocument();
    expect(screen.getByText('DIG-50').closest('li')).not.toHaveAttribute('data-highlighted');
  });

  test('Send plan saves a changed direction and clears the old marks', async () => {
    // given
    const save = vi.fn(() => Promise.resolve(null));
    const raw = { projects: [{ jiraKey: 'DIG' }] };
    const { mark } = triageSetup({ config: { raw: () => Promise.resolve({ raw, error: null }), save } });
    await screen.findByRole('button', { name: /^DIG-41/ });
    await sendPlan('Vault first');
    mark({ kind: 'drop', key: 'DIG-41' });
    expect(screen.getByRole('button', { name: 'Delete 1 dropped…' })).toBeInTheDocument();
    // when
    await sendPlan(' and search');
    // then
    expect(save).toHaveBeenNthCalledWith(1, { projects: [{ jiraKey: 'DIG', direction: 'Vault first' }] });
    expect(screen.queryByRole('button', { name: /dropped…$/ })).not.toBeInTheDocument();
  });

  test('Send plan with the saved direction saves nothing', async () => {
    // given
    const save = vi.fn(() => Promise.resolve(null));
    const { projects, ...rest } = FAKE_CONFIG.data ?? { projects: [] };
    const saved = projects.map((p) => ({ ...p, direction: 'Vault first' }));
    useMaple.setState({ config: { ...FAKE_CONFIG, data: { ...rest, projects: saved } as MapleConfig } });
    triageSetup({ config: { save } });
    await screen.findByRole('button', { name: /^DIG-41/ });
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Plan' })).toBeEnabled();
    });
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Plan' }));
    expect(screen.getByRole('textbox', { name: 'Direction' })).toHaveValue('Vault first');
    await userEvent.click(screen.getByRole('button', { name: 'Send plan' }));
    // then
    expect(save).not.toHaveBeenCalled();
  });

  test('a direction that cannot be saved shows the error under the planner', async () => {
    // given
    triageSetup({ config: { raw: () => Promise.resolve({ raw: null, error: 'bad yaml' }) } });
    await screen.findByTestId('claude-pane');
    // when
    await sendPlan('Vault first');
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('saving direction: bad yaml');
  });

  test('Escape in the direction box keeps the card details open', async () => {
    // given
    triageSetup();
    await userEvent.click(await screen.findByRole('button', { name: /^DIG-41/ }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Plan' })).toBeEnabled();
    });
    await userEvent.click(screen.getByRole('button', { name: 'Plan' }));
    // when
    await userEvent.keyboard('{Escape}');
    // then
    expect(screen.queryByRole('textbox', { name: 'Direction' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close details' })).toBeInTheDocument();
  });

  test('New card files the card, moves it into the sprint, and asks the planner to refine it', async () => {
    // given
    const newCard = vi.fn(() => Promise.resolve({ key: 'DIG-80', url: 'https://jira.example/browse/DIG-80' }));
    const moveToSprint = vi.fn(() => Promise.resolve());
    const { sendPrompt } = triageSetup({ jira: { newCard, moveToSprint } });
    await screen.findByRole('button', { name: /^DIG-41/ });
    // when
    await createCard('Search the vault');
    // then
    await waitFor(() => {
      expect(sendPrompt).toHaveBeenCalledWith(expect.any(String), '/refine DIG DIG-80');
    });
    expect(newCard).toHaveBeenCalledWith('DIG', { summary: 'Search the vault', note: '' });
    expect(moveToSprint).toHaveBeenCalledWith(SPRINT.id, ['DIG-80']);
  });

  test('without an active sprint a new card stays in the backlog and is still refined', async () => {
    // given
    const sprint = () => Promise.resolve({ data: null, error: null, fetchedAt: null });
    const newCard = vi.fn(() => Promise.resolve({ key: 'DIG-80', url: 'https://jira.example/browse/DIG-80' }));
    const moveToSprint = vi.fn(() => Promise.resolve());
    const { sendPrompt } = triageSetup({ jira: { sprint, newCard, moveToSprint } });
    await screen.findByText('No active sprint');
    // when
    await createCard('Search the vault');
    // then
    await waitFor(() => {
      expect(sendPrompt).toHaveBeenCalledWith(expect.any(String), '/refine DIG DIG-80');
    });
    expect(newCard).toHaveBeenCalledTimes(1);
    expect(moveToSprint).not.toHaveBeenCalled();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: 'Card summary' })).not.toBeInTheDocument();
  });

  test('a card that cannot be filed shows the error and keeps the form', async () => {
    // given
    const newCard = vi.fn(() => Promise.reject(new Error('creating card: Jira returned 400')));
    const { sendPrompt } = triageSetup({ jira: { newCard } });
    await screen.findByRole('button', { name: /^DIG-41/ });
    // when
    await createCard('Search the vault');
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('creating card: Jira returned 400');
    expect(screen.getByRole('textbox', { name: 'Card summary' })).toHaveValue('Search the vault');
    expect(sendPrompt).not.toHaveBeenCalled();
  });

  test('a filed card that misses the sprint is still refined and cannot be filed twice', async () => {
    // given
    const newCard = vi.fn(() => Promise.resolve({ key: 'DIG-80', url: 'https://jira.example/browse/DIG-80' }));
    const moveToSprint = vi.fn(() => Promise.reject(new Error('moving cards to sprint: Jira returned 400')));
    const { sendPrompt } = triageSetup({ jira: { newCard, moveToSprint } });
    await screen.findByRole('button', { name: /^DIG-41/ });
    // when
    await createCard('Search the vault');
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'adding new card DIG-80: moving cards to sprint: Jira returned 400',
    );
    expect(screen.queryByRole('textbox', { name: 'Card summary' })).not.toBeInTheDocument();
    expect(sendPrompt).toHaveBeenCalledWith(expect.any(String), '/refine DIG DIG-80');
  });

  test('Move test cards to Done closes open test cards after confirming', async () => {
    // given
    const labels = ['test-card'];
    const cards = [card('DIG-41', 'To Do', { labels }), card('DIG-42', 'Done', { labels }), card('DIG-43', 'To Do')];
    const sprint = () => Promise.resolve({ data: { ...SPRINT, cards }, error: null, fetchedAt: null });
    const closeCards = vi.fn(() => Promise.resolve());
    triageSetup({ jira: { sprint, closeCards } });
    await userEvent.click(await screen.findByRole('button', { name: 'Move 1 test card to Done…' }));
    const dialog = screen.getByRole('dialog', { name: 'Move test cards to Done?' });
    expect(dialog).toHaveTextContent('DIG-41 Summary of DIG-41');
    expect(closeCards).not.toHaveBeenCalled();
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Move 1 to Done' }));
    // then
    expect(closeCards.mock.calls).toEqual([[['DIG-41']]]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('more than 50 test cards are moved to Done 50 at a time', async () => {
    // given
    const closeCards = vi.fn<Window['maple']['jira']['closeCards']>(() => Promise.resolve());
    const cards = Array.from({ length: 51 }, (_, i) =>
      card(`DIG-${String(100 + i)}`, 'To Do', { labels: ['test-card'] }),
    );
    const backlog = () => Promise.resolve({ data: [{ epic: null, cards }], error: null, fetchedAt: null });
    triageSetup({ jira: { backlog, closeCards } });
    await userEvent.click(await screen.findByRole('button', { name: 'Move 51 test cards to Done…' }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Move 51 to Done' }));
    // then
    await waitFor(() => {
      expect(closeCards.mock.calls.map(([keys]) => keys.length)).toEqual([50, 1]);
    });
  });

  test('a failed move to Done shows the error and still reloads the board', async () => {
    // given
    const cards = [card('DIG-41', 'To Do', { labels: ['test-card'] })];
    const sprint = vi.fn(() => Promise.resolve({ data: { ...SPRINT, cards }, error: null, fetchedAt: null }));
    const closeCards = vi.fn(() => Promise.reject(new Error('moving DIG-41 to Done: no transition to Done')));
    triageSetup({ jira: { sprint, closeCards } });
    await userEvent.click(await screen.findByRole('button', { name: 'Move 1 test card to Done…' }));
    sprint.mockClear();
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Move 1 to Done' }));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('moving DIG-41 to Done: no transition to Done');
    expect(sprint).toHaveBeenCalled();
  });

  test('cards refined out of the backlog can be added to the sprint in one go', async () => {
    // given
    const before = [card('DIG-50', 'To Do', { labels: ['needs-refinement'] }), card('DIG-51', 'To Do')];
    const { reload, moveToSprint } = await refineSetup(before);
    await userEvent.click(screen.getByRole('button', { name: 'Refine' }));
    expect(screen.queryByRole('button', { name: /refined to sprint/ })).not.toBeInTheDocument();
    reload([card('DIG-50', 'To Do'), card('DIG-51', 'To Do')]);
    // when
    await userEvent.click(await screen.findByRole('button', { name: 'Add 1 refined to sprint' }));
    // then
    expect(moveToSprint.mock.calls).toEqual([[SPRINT.id, ['DIG-50']]]);
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /refined to sprint|Adding/ })).not.toBeInTheDocument();
    });
  });

  test('a failed Add refined shows the error and can be tried again', async () => {
    // given
    const moveToSprint = vi.fn(() => Promise.reject(new Error('moving cards to sprint: Jira returned 400')));
    const labels = ['needs-refinement'];
    const { reload } = await refineSetup([card('DIG-50', 'To Do', { labels })], { moveToSprint });
    await userEvent.click(screen.getByRole('button', { name: 'Refine' }));
    reload([card('DIG-50', 'To Do')]);
    // when
    await userEvent.click(await screen.findByRole('button', { name: 'Add 1 refined to sprint' }));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('moving cards to sprint: Jira returned 400');
    expect(screen.getByRole('button', { name: 'Add 1 refined to sprint' })).toBeEnabled();
  });

  test('refined cards offer no Add without an active sprint', async () => {
    // given
    const sprint = () => Promise.resolve({ data: null, error: null, fetchedAt: null });
    const labels = ['needs-refinement'];
    const { reload } = await refineSetup([card('DIG-50', 'To Do', { labels })], { sprint });
    await userEvent.click(screen.getByRole('button', { name: 'Refine' }));
    // when
    reload([card('DIG-50', 'To Do')]);
    // then
    expect(await screen.findByText('Nothing to refine')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /refined to sprint/ })).not.toBeInTheDocument();
  });

  test('a rework card that never needed refinement counts as refined once its description changes', async () => {
    // given
    const { mark, reload } = await refineSetup([card('DIG-50', 'To Do')]);
    await sendPlan('Vault first');
    mark({ kind: 'rework', key: 'DIG-50' });
    await userEvent.click(screen.getByRole('button', { name: 'Refine' }));
    expect(screen.queryByRole('button', { name: /refined to sprint/ })).not.toBeInTheDocument();
    // when
    reload([card('DIG-50', 'To Do', { descriptionMd: 'Rewritten' })]);
    // then
    expect(await screen.findByRole('button', { name: 'Add 1 refined to sprint' })).toBeInTheDocument();
  });

  test('a second refine keeps the cards the first one finished', async () => {
    // given
    const labels = ['needs-refinement'];
    const { reload } = await refineSetup([card('DIG-50', 'To Do', { labels })]);
    await userEvent.click(screen.getByRole('button', { name: 'Refine' }));
    reload([card('DIG-50', 'To Do'), card('DIG-51', 'To Do', { labels })]);
    await screen.findByRole('button', { name: 'Add 1 refined to sprint' });
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Refine' }));
    reload([card('DIG-50', 'To Do'), card('DIG-51', 'To Do')]);
    // then
    expect(await screen.findByRole('button', { name: 'Add 2 refined to sprint' })).toBeInTheDocument();
  });

  test('dropped cards are deleted after confirming and the board reloads', async () => {
    // given
    const deleteCards = vi.fn(() => Promise.resolve());
    const { backlog, mark } = triageSetup({ jira: { deleteCards } });
    await screen.findByRole('button', { name: /^DIG-41/ });
    await sendPlan('Vault first');
    mark({ kind: 'drop', key: 'DIG-50' });
    await userEvent.click(await screen.findByRole('button', { name: 'Delete 1 dropped…' }));
    expect(deleteCards).not.toHaveBeenCalled();
    backlog.mockClear();
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Delete 1 card' }));
    // then
    expect(deleteCards).toHaveBeenCalledWith(['DIG-50']);
    await waitFor(() => {
      expect(backlog).toHaveBeenCalled();
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('a card dropped while the delete check is open is not added to it', async () => {
    // given
    const { mark } = triageSetup();
    await screen.findByRole('button', { name: /^DIG-41/ });
    await sendPlan('Vault first');
    mark({ kind: 'drop', key: 'DIG-50' });
    await userEvent.click(await screen.findByRole('button', { name: 'Delete 1 dropped…' }));
    // when
    mark({ kind: 'drop', key: 'DIG-41' });
    // then
    expect(within(screen.getByRole('dialog')).getAllByRole('checkbox')).toHaveLength(1);
  });

  test('more than 50 dropped cards are deleted 50 at a time', async () => {
    // given
    const deleteCards = vi.fn<Window['maple']['jira']['deleteCards']>(() => Promise.resolve());
    const cards = Array.from({ length: 51 }, (_, i) => card(`DIG-${String(100 + i)}`, 'To Do'));
    const { mark } = triageSetup({
      jira: {
        deleteCards,
        backlog: () => Promise.resolve({ data: [{ epic: null, cards }], error: null, fetchedAt: null }),
      },
    });
    await screen.findByRole('button', { name: /^DIG-41/ });
    await sendPlan('Vault first');
    cards.forEach(({ key }) => {
      mark({ kind: 'drop', key });
    });
    await userEvent.click(await screen.findByRole('button', { name: 'Delete 51 dropped…' }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Delete 51 cards' }));
    // then
    await waitFor(() => {
      expect(deleteCards.mock.calls.map(([keys]) => keys.length)).toEqual([50, 1]);
    });
  });

  test('a failed delete shows the error and still reloads the board', async () => {
    // given
    const deleteCards = vi.fn(() => Promise.reject(new Error('deleting DIG-50: Jira returned 403')));
    const { sprint, mark } = triageSetup({ jira: { deleteCards } });
    await screen.findByRole('button', { name: /^DIG-41/ });
    await sendPlan('Vault first');
    mark({ kind: 'drop', key: 'DIG-50' });
    await userEvent.click(await screen.findByRole('button', { name: 'Delete 1 dropped…' }));
    sprint.mockClear();
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Delete 1 card' }));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('deleting DIG-50: Jira returned 403');
    expect(sprint).toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('Send plan sends the open sprint and backlog cards without the Done ones', async () => {
    // given
    const { sendPrompt } = triageSetup();
    await screen.findByRole('button', { name: /^DIG-41/ });
    // when
    await sendPlan('Vault first');
    // then
    const sent = sendPrompt.mock.lastCall?.[1].match(/^DIG-\d+(?= \|)/gm);
    expect(sent).toEqual(['DIG-41', 'DIG-44', 'DIG-45', 'DIG-50', 'DIG-51']);
  });

  test.each([
    {
      name: 'the sprint loads',
      area: 'sprint',
      answer: () => new Promise<never>(() => undefined),
      want: 'Cards are loading',
    },
    {
      name: 'the backlog loads',
      area: 'backlog',
      answer: () => new Promise<never>(() => undefined),
      want: 'Cards are loading',
    },
    { name: 'the sprint has failed', area: 'sprint', answer: failedRead, want: 'Jira is unreachable' },
    { name: 'the backlog has failed', area: 'backlog', answer: failedRead, want: 'Jira is unreachable' },
  ])('Plan is off while $name', async ({ area, answer, want }) => {
    // given
    const overrides = { jira: { [area]: answer } };
    // when
    triageSetup(overrides);
    // then
    expect(await screen.findByText(want)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Plan' })).toBeDisabled();
  });

  test.each([
    { name: 'a failed refresh still holds the older cards', data: SPRINT, error: 'timed out' },
    { name: 'the project has no active sprint', data: null, error: null },
  ])('Plan stays on when $name', async ({ data, error }) => {
    // given
    const sprint = () => Promise.resolve({ data, error, fetchedAt: null });
    // when
    triageSetup({ jira: { sprint } });
    // then
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Plan' })).toBeEnabled();
    });
  });

  test('accepted cards leave the Accept buttons once the backlog reloads without them', async () => {
    // given
    const loads = [BACKLOG, [{ epic: null, cards: [card('DIG-51', 'In Progress')] }]];
    const backlog = vi.fn(() => Promise.resolve({ data: loads.shift() ?? null, error: null, fetchedAt: null }));
    const { emit } = acceptSetup({ backlog });
    await screen.findByTestId('claude-pane');
    await showBacklog();
    await showEveryStatus();
    emit(['DIG-50']);
    await userEvent.click(await screen.findByRole('button', { name: 'Add 1 to sprint…' }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Add to sprint' }));
    // then
    expect(await screen.findByText('Backlog (1)')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Add \d+ (to sprint|and start)…$/ })).not.toBeInTheDocument();
  });

  test('confirming with no active sprint shows the error and moves nothing', async () => {
    // given
    const { emit, moveToSprint } = acceptSetup({
      sprint: () => Promise.resolve({ data: null, error: null, fetchedAt: null }),
    });
    await screen.findByText('No active sprint');
    await showBacklog();
    emit(['DIG-50']);
    await userEvent.click(await screen.findByRole('button', { name: 'Add 1 to sprint…' }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Add to sprint' }));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent(/^moving cards to sprint: no active sprint$/);
    expect(moveToSprint).not.toHaveBeenCalled();
  });

  test('Clear hides a failed move', async () => {
    // given
    const moveToSprint = vi.fn(() => Promise.reject(new Error('moving cards to sprint: Jira returned 400')));
    const { emit } = acceptSetup({ moveToSprint });
    await screen.findByTestId('claude-pane');
    await showBacklog();
    emit(['DIG-41', 'DIG-50']);
    await userEvent.click(await screen.findByRole('button', { name: 'Add 1 to sprint…' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add to sprint' }));
    await screen.findByRole('alert');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
    // then
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test('Accept moves every suggested backlog card in backlog order and names each in the dialog', async () => {
    // given
    const groups = [{ epic: null, cards: [card('DIG-50', 'To Do'), card('DIG-52', 'To Do')] }];
    const { emit, moveToSprint } = acceptSetup({
      backlog: () => Promise.resolve({ data: groups, error: null, fetchedAt: null }),
    });
    await screen.findByTestId('claude-pane');
    await showBacklog();
    emit(['DIG-52', 'DIG-50']);
    await userEvent.click(await screen.findByRole('button', { name: 'Add 2 to sprint…' }));
    expect(screen.getByRole('dialog')).toHaveTextContent('DIG-50 Summary of DIG-50; DIG-52 Summary of DIG-52');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Add to sprint' }));
    // then
    expect(moveToSprint).toHaveBeenCalledWith(SPRINT.id, ['DIG-50', 'DIG-52']);
  });

  test('ticking backlog cards offers Add 2 to sprint and moves them in backlog order', async () => {
    // given
    const { moveToSprint, sprint, backlog } = acceptSetup();
    await screen.findByTestId('claude-pane');
    await showBacklog();
    await showEveryStatus();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select DIG-51' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select DIG-50' }));
    const sprintLoads = sprint.mock.calls.length;
    const backlogLoads = backlog.mock.calls.length;
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Add 2 to sprint' }));
    // then
    expect(moveToSprint).toHaveBeenCalledTimes(1);
    expect(moveToSprint).toHaveBeenCalledWith(SPRINT.id, ['DIG-50', 'DIG-51']);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => {
      expect(sprint.mock.calls.length).toBeGreaterThan(sprintLoads);
    });
    expect(backlog.mock.calls.length).toBeGreaterThan(backlogLoads);
    expect(screen.getByRole('checkbox', { name: 'Select DIG-50' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Select DIG-51' })).not.toBeChecked();
    expect(screen.queryByRole('button', { name: /^Add \d+ to sprint$/ })).not.toBeInTheDocument();
  });

  test('Add moves only backlog ticks and Start starts only To Do ticks', async () => {
    // given
    const startCard = vi.fn<Window['maple']['tabs']['startCard']>(() => Promise.resolve(null));
    const { moveToSprint } = acceptSetup({}, startCard);
    await screen.findByTestId('claude-pane');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select DIG-41' }));
    await showBacklog();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select DIG-50' }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Add 1 to sprint' }));
    // then
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: 'Add 1 to sprint' })).not.toBeInTheDocument();
    });
    expect(moveToSprint).toHaveBeenCalledWith(SPRINT.id, ['DIG-50']);
    expect(startCard).not.toHaveBeenCalled();
    // when
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select DIG-50' }));
    await showBoard();
    expect(screen.getByRole('checkbox', { name: 'Select DIG-41' })).toBeChecked();
    moveToSprint.mockClear();
    await userEvent.click(screen.getByRole('button', { name: 'Start 1 selected' }));
    // then
    await waitFor(() => {
      expect(startCard).toHaveBeenCalledWith('DIG', 'DIG-41');
    });
    expect(startCard).toHaveBeenCalledTimes(1);
    expect(moveToSprint).not.toHaveBeenCalled();
  });

  test('Add moves only the ticked backlog cards on screen', async () => {
    // given
    const { moveToSprint } = acceptSetup();
    await showBacklog();
    await showEveryStatus();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select DIG-50' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select DIG-51' }));
    expect(screen.getByRole('button', { name: 'Add 2 to sprint' })).toBeInTheDocument();
    // when
    await userEvent.click(screen.getByRole('checkbox', { name: 'In Progress' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add 1 to sprint' }));
    // then
    expect(moveToSprint).toHaveBeenCalledTimes(1);
    expect(moveToSprint).toHaveBeenCalledWith(SPRINT.id, ['DIG-50']);
  });

  test('the board offers no Add for backlog ticks, and Backlog keeps them and its filters', async () => {
    // given
    acceptSetup();
    await showBacklog();
    await showEveryStatus();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select DIG-51' }));
    // when
    await showBoard();
    // then
    expect(screen.queryByRole('button', { name: /^Add \d+ to sprint$/ })).not.toBeInTheDocument();
    // when
    await showBacklog();
    // then
    expect(screen.getByRole('checkbox', { name: 'Select DIG-51' })).toBeChecked();
    expect(screen.getByRole('button', { name: 'Add 1 to sprint' })).toBeInTheDocument();
  });

  test('a failed Add keeps the backlog ticks and shows the error under the planner', async () => {
    // given
    const moveToSprint = vi.fn(() => Promise.reject(new Error('moving cards to sprint: boom')));
    acceptSetup({ moveToSprint });
    await screen.findByTestId('claude-pane');
    await showBacklog();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select DIG-50' }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Add 1 to sprint' }));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent(/^moving cards to sprint: boom$/);
    expect(screen.getByRole('button', { name: 'Add 1 to sprint' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Select DIG-50' })).toBeChecked();
  });

  test('a failed Add still reloads the sprint and backlog', async () => {
    // given
    const moveToSprint = vi.fn(() => Promise.reject(new Error('moving cards to sprint: assigning DIG-50: boom')));
    const { sprint, backlog } = acceptSetup({ moveToSprint });
    await screen.findByTestId('claude-pane');
    await showBacklog();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select DIG-50' }));
    const sprintLoads = sprint.mock.calls.length;
    const backlogLoads = backlog.mock.calls.length;
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Add 1 to sprint' }));
    // then
    await screen.findByRole('alert');
    await waitFor(() => {
      expect(sprint.mock.calls.length).toBeGreaterThan(sprintLoads);
    });
    expect(backlog.mock.calls.length).toBeGreaterThan(backlogLoads);
  });

  test.each([
    {
      name: 'Add to sprint',
      open: async (emit: (keys: string[]) => void) => {
        emit([]);
        await openBacklogCard('DIG-50');
        await userEvent.click(screen.getByRole('button', { name: 'Add to sprint…' }));
      },
      confirm: 'Add to sprint',
    },
    {
      name: 'Add 1 and start…',
      open: async (emit: (keys: string[]) => void) => {
        emit(['DIG-50']);
        await userEvent.click(await screen.findByRole('button', { name: 'Add 1 and start…' }));
      },
      confirm: 'Add and start',
    },
  ])('a failed $name still reloads the sprint and backlog and starts nothing', async ({ open, confirm }) => {
    // given
    const moveToSprint = vi.fn(() => Promise.reject(new Error('moving cards to sprint: assigning DIG-50: boom')));
    const { emit, sprint, backlog, startCard } = acceptSetup({ moveToSprint });
    await screen.findByTestId('claude-pane');
    await showBacklog();
    await open(emit);
    const sprintLoads = sprint.mock.calls.length;
    const backlogLoads = backlog.mock.calls.length;
    // when
    await userEvent.click(screen.getByRole('button', { name: confirm }));
    // then
    await screen.findByRole('alert');
    await waitFor(() => {
      expect(sprint.mock.calls.length).toBeGreaterThan(sprintLoads);
    });
    expect(backlog.mock.calls.length).toBeGreaterThan(backlogLoads);
    expect(startCard).not.toHaveBeenCalled();
  });

  test('Clear unticks backlog cards too', async () => {
    // given
    acceptSetup();
    await screen.findByTestId('claude-pane');
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select DIG-41' }));
    await showBacklog();
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select DIG-50' }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
    // then
    expect(screen.getByRole('checkbox', { name: 'Select DIG-50' })).not.toBeChecked();
    expect(screen.queryByRole('button', { name: /^Add \d+ to sprint$/ })).not.toBeInTheDocument();
    await showBoard();
    expect(screen.getByRole('checkbox', { name: 'Select DIG-41' })).not.toBeChecked();
  });

  test('backlog rows have no checkboxes with no active sprint', async () => {
    // given
    acceptSetup({ sprint: () => Promise.resolve({ data: null, error: null, fetchedAt: null }) });
    await screen.findByText('No active sprint');
    // when
    await showBacklog();
    // then
    expect(screen.queryAllByRole('checkbox', { name: /^Select/ })).toEqual([]);
  });

  test('clicking a backlog card opens the panel with its description', async () => {
    // given
    acceptSetup({ backlog: () => Promise.resolve({ data: BLOCKED_BACKLOG, error: null, fetchedAt: null }) });
    // when
    await openBacklogCard('DIG-50');
    // then
    const panel = screen.getByRole('complementary');
    expect(panel).toHaveTextContent('DIG-50 Summary of DIG-50');
    expect(within(panel).getByText('Goal:')).toBeInTheDocument();
    expect(within(panel).getByRole('button', { name: 'Add to sprint…' })).toBeEnabled();
  });

  test('Add to sprint reads Adding… after confirming until the move settles', async () => {
    // given
    let finish: () => void = () => undefined;
    const moveToSprint = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const backlog = vi.fn(() => Promise.resolve({ data: BLOCKED_BACKLOG, error: null, fetchedAt: null }));
    acceptSetup({ backlog, moveToSprint });
    await openBacklogCard('DIG-50');
    await userEvent.click(screen.getByRole('button', { name: 'Add to sprint…' }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Add to sprint' }));
    // then
    expect(screen.getByRole('button', { name: 'Adding…' })).toBeDisabled();
    // when
    await act(async () => {
      finish();
      await Promise.resolve();
    });
    // then
    expect(screen.getByRole('button', { name: 'Add to sprint…' })).toBeEnabled();
  });

  test('Add to sprint moves the card only after confirming', async () => {
    // given
    const backlog = vi.fn(() => Promise.resolve({ data: BLOCKED_BACKLOG, error: null, fetchedAt: null }));
    const { moveToSprint, sprint } = acceptSetup({ backlog });
    await openBacklogCard('DIG-50');
    await userEvent.click(screen.getByRole('button', { name: 'Add to sprint…' }));
    expect(screen.getByRole('dialog', { name: 'Add to sprint?' })).toHaveTextContent('DIG-50 Summary of DIG-50');
    expect(screen.getByRole('dialog')).toHaveTextContent(SPRINT.name);
    expect(moveToSprint).not.toHaveBeenCalled();
    const sprintLoads = sprint.mock.calls.length;
    const backlogLoads = backlog.mock.calls.length;
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Add to sprint' }));
    // then
    expect(moveToSprint).toHaveBeenCalledWith(SPRINT.id, ['DIG-50']);
    await waitFor(() => {
      expect(sprint.mock.calls.length).toBeGreaterThan(sprintLoads);
    });
    expect(backlog.mock.calls.length).toBeGreaterThan(backlogLoads);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test.each([
    { name: 'no blockers', blockedBy: [], want: 'Move DIG-50 Summary of DIG-50 into DIG Sprint 3?' },
    {
      name: 'a Done blocker',
      blockedBy: [{ key: 'DIG-40', status: 'Done' as const }],
      want: 'Move DIG-50 Summary of DIG-50 into DIG Sprint 3?',
    },
    {
      name: 'unfinished blockers',
      blockedBy: [
        { key: 'DIG-40', status: 'In Progress' as const },
        { key: 'DIG-39', status: 'Done' as const },
        { key: 'DIG-38', status: 'To Do' as const },
      ],
      want: 'Move DIG-50 Summary of DIG-50 into DIG Sprint 3? Blocked by DIG-40, DIG-38.',
    },
  ])('the confirm text names unfinished blockers: $name', async ({ blockedBy, want }) => {
    // given
    const groups = [{ epic: null, cards: [card('DIG-50', 'To Do', { blockedBy }), card('DIG-51', 'To Do')] }];
    acceptSetup({ backlog: () => Promise.resolve({ data: groups, error: null, fetchedAt: null }) });
    await openBacklogCard('DIG-50');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Add to sprint…' }));
    // then
    expect(screen.getByRole('dialog').querySelector('p')?.textContent).toBe(want);
  });

  test('a retry after a failed move clears the error', async () => {
    // given
    const moveToSprint = vi
      .fn<Window['maple']['jira']['moveToSprint']>()
      .mockRejectedValueOnce(new Error('moving cards to sprint: Jira returned 400'))
      .mockResolvedValue(undefined);
    acceptSetup({
      moveToSprint,
      backlog: () => Promise.resolve({ data: BLOCKED_BACKLOG, error: null, fetchedAt: null }),
    });
    await openBacklogCard('DIG-50');
    await userEvent.click(screen.getByRole('button', { name: 'Add to sprint…' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add to sprint' }));
    await screen.findByRole('alert');
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Add to sprint…' }));
    await userEvent.click(screen.getByRole('button', { name: 'Add to sprint' }));
    // then
    await waitFor(() => {
      expect(moveToSprint).toHaveBeenCalledTimes(2);
    });
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test('a moved card switches the panel to Start', async () => {
    // given
    const moved = { ...SPRINT, cards: [...SPRINT.cards, card('DIG-50', 'To Do')] };
    const sprint = vi
      .fn<Window['maple']['jira']['sprint']>()
      .mockResolvedValueOnce({ data: SPRINT, error: null, fetchedAt: null })
      .mockResolvedValue({ data: moved, error: null, fetchedAt: null });
    acceptSetup({ sprint, backlog: () => Promise.resolve({ data: BLOCKED_BACKLOG, error: null, fetchedAt: null }) });
    await openBacklogCard('DIG-50');
    await userEvent.click(screen.getByRole('button', { name: 'Add to sprint…' }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Add to sprint' }));
    // then
    const panel = screen.getByRole('complementary');
    expect(await within(panel).findByRole('button', { name: 'Start' })).toBeInTheDocument();
    expect(within(panel).queryByRole('button', { name: 'Add to sprint…' })).not.toBeInTheDocument();
  });

  test('Cancel on Add to sprint closes the dialog without touching Jira', async () => {
    // given
    const { moveToSprint } = acceptSetup({
      backlog: () => Promise.resolve({ data: BLOCKED_BACKLOG, error: null, fetchedAt: null }),
    });
    await openBacklogCard('DIG-50');
    await userEvent.click(screen.getByRole('button', { name: 'Add to sprint…' }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    // then
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(moveToSprint).not.toHaveBeenCalled();
  });

  test('a failed Add to sprint shows the error under the planner', async () => {
    // given
    const moveToSprint = vi.fn(() =>
      Promise.reject(
        new Error("Error invoking remote method 'jira:moveToSprint': Error: moving cards to sprint: Jira returned 400"),
      ),
    );
    acceptSetup({
      moveToSprint,
      backlog: () => Promise.resolve({ data: BLOCKED_BACKLOG, error: null, fetchedAt: null }),
    });
    await openBacklogCard('DIG-50');
    await userEvent.click(screen.getByRole('button', { name: 'Add to sprint…' }));
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Add to sprint' }));
    // then
    const alert = await within(screen.getByTestId('planner')).findByRole('alert');
    expect(alert).toHaveTextContent(/^moving cards to sprint: Jira returned 400$/);
    expect(within(screen.getByRole('complementary')).queryByRole('alert')).not.toBeInTheDocument();
  });

  test('Add to sprint is disabled with no active sprint', async () => {
    // given
    acceptSetup({
      sprint: () => Promise.resolve({ data: null, error: null, fetchedAt: null }),
      backlog: () => Promise.resolve({ data: BLOCKED_BACKLOG, error: null, fetchedAt: null }),
    });
    await screen.findByText('No active sprint');
    // when
    await openBacklogCard('DIG-50');
    // then
    expect(screen.getByRole('button', { name: 'Add to sprint…' })).toBeDisabled();
  });

  test('the queue pill sits in the sprint header and lists backlog and other-project cards', async () => {
    // given
    const queue = {
      cards: [
        { projectKey: 'DIG', cardKey: 'DIG-41' },
        { projectKey: 'DIG', cardKey: 'DIG-50' },
        { projectKey: 'BEAR', cardKey: 'BEAR-7' },
      ],
      working: 4,
      limit: 4,
      waitingFor: 'room' as const,
      gapSeconds: 90,
      failure: null,
    };
    fakeMaple({
      tabs: { startQueue: () => Promise.resolve(queue) },
      jira: {
        sprint: () => Promise.resolve({ data: READY, error: null, fetchedAt: null }),
        backlog: () => Promise.resolve({ data: BACKLOG, error: null, fetchedAt: null }),
      },
    });
    render(<HomeTab projectKey="DIG" />);
    await screen.findByRole('button', { name: /^DIG-41/ });
    const pill = await within(screen.getByRole('banner')).findByRole('button', { name: /^3 queued/ });
    // when
    await userEvent.click(pill);
    // then
    const items = within(screen.getByRole('list', { name: 'Start queue' })).getAllByRole('listitem');
    expect(items.map((item) => item.firstElementChild?.textContent)).toEqual([
      '#1 DIG-41 Summary of DIG-41',
      '#2 DIG-50 Summary of DIG-50',
      '#3 BEAR-7',
    ]);
  });

  test('a ticked card that gets queued drops out of the selection', async () => {
    // given
    let emit: (state: QueueState) => void = () => undefined;
    fakeMaple({
      tabs: {
        onQueue: (cb: (state: QueueState) => void) => {
          emit = cb;
          return vi.fn();
        },
      },
      jira: { sprint: () => Promise.resolve({ data: READY, error: null, fetchedAt: null }) },
    });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('checkbox', { name: 'Select DIG-41' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select DIG-42' }));
    // when
    act(() => {
      emit({
        cards: [{ projectKey: 'DIG', cardKey: 'DIG-41' }],
        working: 4,
        limit: 4,
        waitingFor: 'room',
        gapSeconds: 90,
        failure: null,
      });
    });
    // then
    expect(screen.getByRole('button', { name: 'Start 1 selected' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Select DIG-41' })).not.toBeInTheDocument();
  });

  test('a failed queued start shows under the planner bar', async () => {
    // given
    const queue = {
      cards: [],
      working: 0,
      limit: 4,
      waitingFor: null,
      gapSeconds: 90,
      failure: 'starting DIG-41: no worktree',
    };
    fakeMaple({
      tabs: { startQueue: () => Promise.resolve(queue) },
      jira: { sprint: () => Promise.resolve({ data: READY, error: null, fetchedAt: null }) },
    });
    // when
    render(<HomeTab projectKey="DIG" />);
    // then
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('starting DIG-41: no worktree');
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByRole('banner')).not.toContainElement(alert);
    expect(screen.getByTestId('planner')).toContainElement(alert);
  });

  test('a queued card shows its place in the details instead of Start', async () => {
    // given
    const queue = {
      cards: [{ projectKey: 'DIG', cardKey: 'DIG-41' }],
      working: 4,
      limit: 4,
      waitingFor: 'room' as const,
      gapSeconds: 90,
      failure: null,
    };
    fakeMaple({
      tabs: { startQueue: () => Promise.resolve(queue) },
      jira: { sprint: () => Promise.resolve({ data: READY, error: null, fetchedAt: null }) },
    });
    render(<HomeTab projectKey="DIG" />);
    await screen.findByText('Queued #1');
    // when
    await userEvent.click(screen.getByRole('button', { name: /^DIG-41/ }));
    // then
    const details = screen.getByRole('complementary');
    expect(within(details).getByText('Queued #1')).toBeInTheDocument();
    expect(within(details).queryByRole('button', { name: 'Start' })).not.toBeInTheDocument();
  });

  test('Escape closes the queue list and leaves the details open', async () => {
    // given
    const queue = {
      cards: [{ projectKey: 'DIG', cardKey: 'DIG-41' }],
      working: 4,
      limit: 4,
      waitingFor: 'room' as const,
      gapSeconds: 90,
      failure: null,
    };
    fakeMaple({
      tabs: { startQueue: () => Promise.resolve(queue) },
      jira: { sprint: () => Promise.resolve({ data: READY, error: null, fetchedAt: null }) },
    });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('button', { name: /^DIG-42/ }));
    screen.getByRole('button', { name: /^1 queued/ }).focus();
    await userEvent.keyboard('{Enter}');
    expect(screen.getByRole('list', { name: 'Start queue' })).toBeInTheDocument();
    // when
    await userEvent.keyboard('{Escape}');
    // then
    expect(screen.queryByRole('list', { name: 'Start queue' })).not.toBeInTheDocument();
    expect(screen.getByRole('complementary')).toBeInTheDocument();
  });

  test('picking a person hides the other cards and their counts', async () => {
    // given
    fakeMaple({ jira: { sprint: () => Promise.resolve({ data: SHARED, error: null, fetchedAt: null }) } });
    render(<HomeTab projectKey="DIG" />);
    const filter = await screen.findByRole('combobox', { name: 'Filter by assignee' });
    // when
    await userEvent.selectOptions(filter, 'Avery');
    // then
    expect(screen.getByRole('button', { name: /^DIG-41/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^DIG-42/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^DIG-43/ })).not.toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'In Progress' })).getByRole('heading')).toHaveTextContent(
      'In Progress 0',
    );
    expect(screen.getByText('1 of 2 done')).toBeInTheDocument();
  });

  test('Select ready picks only cards the filter shows', async () => {
    // given
    localStorage.setItem('maple.assignee.DIG', 'b2');
    fakeMaple({ jira: { sprint: () => Promise.resolve({ data: SHARED, error: null, fetchedAt: null }) } });
    render(<HomeTab projectKey="DIG" />);
    // when
    await userEvent.click(await screen.findByRole('button', { name: 'Select ready (1)' }));
    // then
    expect(screen.getByRole('button', { name: /^DIG-42/ })).toHaveAttribute('data-highlighted', 'true');
    expect(screen.getByRole('button', { name: 'Start 1 selected' })).toBeInTheDocument();
  });

  test('Select ready skips cards assigned to someone else', async () => {
    // given
    fakeMaple({
      jira: {
        me: () => Promise.resolve('a1'),
        sprint: () => Promise.resolve({ data: SHARED, error: null, fetchedAt: null }),
      },
    });
    render(<HomeTab projectKey="DIG" />);
    // when
    await userEvent.click(await screen.findByRole('button', { name: 'Select ready (1)' }));
    // then
    expect(screen.getByRole('button', { name: /^DIG-41/ })).toHaveAttribute('data-highlighted', 'true');
    expect(screen.getByRole('button', { name: /^DIG-42/ })).not.toHaveAttribute('data-highlighted');
    expect(screen.getByRole('button', { name: 'Start 1 selected' })).toBeInTheDocument();
  });

  test('a batch drops cards assigned to someone else from the selection', async () => {
    // given
    const { onBatch, emit } = batchEvents();
    fakeMaple({
      jira: {
        me: () => Promise.resolve('a1'),
        sprint: () => Promise.resolve({ data: SHARED, error: null, fetchedAt: null }),
      },
      session: { onBatch },
    });
    render(<HomeTab projectKey="DIG" />);
    await screen.findByRole('button', { name: 'Select ready (1)' });
    // when
    emit(['DIG-41', 'DIG-42']);
    // then
    expect(screen.getByRole('button', { name: 'Start 1 selected' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^DIG-42/ })).not.toHaveAttribute('data-highlighted');
  });

  test('a picked card that the filter hides drops out of the selection', async () => {
    // given
    fakeMaple({ jira: { sprint: () => Promise.resolve({ data: SHARED, error: null, fetchedAt: null }) } });
    render(<HomeTab projectKey="DIG" />);
    await userEvent.click(await screen.findByRole('button', { name: 'Select ready (2)' }));
    expect(screen.getByRole('button', { name: 'Start 2 selected' })).toBeInTheDocument();
    // when
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Filter by assignee' }), 'Avery');
    // then
    expect(screen.getByRole('button', { name: 'Start 1 selected' })).toBeInTheDocument();
  });

  test('Review opens the review and activates its tab', async () => {
    // given
    const { activate, reviewCard } = renderReviewable(
      vi.fn(() => Promise.resolve({ ...tab('t8', 'DIG-60'), review: true })),
    );
    await userEvent.click(await screen.findByRole('button', { name: /^DIG-60/ }));
    // when
    await userEvent.click(await screen.findByRole('button', { name: 'Review' }));
    // then
    expect(reviewCard).toHaveBeenCalledWith('DIG', 'DIG-60');
    await waitFor(() => {
      expect(activate).toHaveBeenCalledWith('t8');
    });
  });

  test('a failed Review shows the error under the planner', async () => {
    // given
    const { activate } = renderReviewable(
      vi.fn(() => Promise.reject(new Error('opening review: finding PR: no open PR for DIG-60'))),
    );
    await userEvent.click(await screen.findByRole('button', { name: /^DIG-60/ }));
    // when
    await userEvent.click(await screen.findByRole('button', { name: 'Review' }));
    // then
    const alert = await within(screen.getByTestId('planner')).findByRole('alert');
    expect(alert).toHaveTextContent('opening review: finding PR: no open PR for DIG-60');
    expect(activate).not.toHaveBeenCalled();
  });
});
