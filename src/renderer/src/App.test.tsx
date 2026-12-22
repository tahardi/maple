import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { App } from './App';
import { useMaple } from './store';
import { FAKE_CONFIG, fakeMaple, RELEASE_CHANNEL } from './testing/fakeMaple';

vi.mock('./claude/ClaudePane', () => ({
  ClaudePane: () => <div data-testid="claude-pane" />,
}));

vi.mock('./card/CardTab', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./card/CardTab')>();
  return {
    CardTab: (props: Parameters<typeof actual.CardTab>[0]) => {
      if (props.tab.cardKey === 'BEAR-9') {
        throw new Error('rendering card: boom');
      }
      return <actual.CardTab {...props} />;
    },
  };
});

vi.mock('./vault/VaultTab', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./vault/VaultTab')>();
  return {
    VaultTab: (props: Parameters<typeof actual.VaultTab>[0]) => {
      if (props.tab.id === 'v9') {
        throw new Error('rendering vault: boom');
      }
      return <actual.VaultTab {...props} />;
    },
  };
});

describe('App', () => {
  beforeEach(() => {
    useMaple.setState(useMaple.getInitialState(), true);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test('shows the Home tab of the first project', async () => {
    // given
    const sprint = vi.fn(() => Promise.resolve({ data: null, error: null, fetchedAt: null }));
    fakeMaple({ jira: { sprint } });
    // when
    render(<App />);
    // then
    expect(await screen.findByText('No active sprint')).toBeInTheDocument();
    expect(sprint).toHaveBeenCalledWith('BEAR');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test('switching project shows that project board', async () => {
    // given
    const sprint = vi.fn(() => Promise.resolve({ data: null, error: null, fetchedAt: null }));
    fakeMaple({ jira: { sprint } });
    render(<App />);
    await screen.findByText('No active sprint');
    // when
    act(() => {
      useMaple.getState().selectProject('DIG');
    });
    // then
    await waitFor(() => {
      expect(sprint).toHaveBeenLastCalledWith('DIG');
    });
  });

  test('shows Home when tabs fail to load', async () => {
    // given
    fakeMaple({
      tabs: {
        list: () => Promise.reject(new Error('listing tabs: not implemented')),
        statuses: () => Promise.reject(new Error('listing statuses: not implemented')),
      },
    });
    // when
    render(<App />);
    // then
    expect(await screen.findByTestId('home')).toBeInTheDocument();
  });

  test('shows a config error with the reload hint', async () => {
    // given
    fakeMaple({
      config: {
        get: () =>
          Promise.resolve({ data: null, error: 'reading config: projects must not be empty', fetchedAt: null }),
      },
    });
    // when
    render(<App />);
    // then
    const banner = await screen.findByRole('alert');
    expect(banner).toHaveTextContent('reading config: projects must not be empty');
    expect(banner).toHaveTextContent(
      'Fix it in Settings (Ctrl+,), or edit ~/.config/maple/config.json and Reload config (Ctrl+Shift+R)',
    );
  });

  test('shows every preflight problem', async () => {
    // given
    fakeMaple({
      preflight: {
        run: () =>
          Promise.resolve([
            { tool: 'gh', message: 'gh is not installed' },
            { tool: 'jira-env', message: 'Jira credentials are missing' },
          ]),
      },
    });
    // when
    render(<App />);
    // then
    const banner = await screen.findByRole('alert');
    expect(banner).toHaveTextContent('gh is not installed');
    expect(banner).toHaveTextContent('Jira credentials are missing');
  });

  test('shows state and restore warnings', async () => {
    // given
    const warnings = ['reading state: state.json is unreadable', 'dropped DIG-44: project DIG is not in config'];
    fakeMaple({ app: { warnings: () => Promise.resolve(warnings) } });
    // when
    render(<App />);
    // then
    const notice = await screen.findByRole('status');
    expect(notice).toHaveAttribute('data-tone', 'warning');
    expect(notice).toHaveTextContent('reading state: state.json is unreadable');
    expect(notice).toHaveTextContent('dropped DIG-44: project DIG is not in config');
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test('shows warnings and a config error as two notices', async () => {
    // given
    fakeMaple({
      app: { warnings: () => Promise.resolve(['reading state: state.json is unreadable']) },
      config: { get: () => Promise.resolve({ data: null, error: 'reading config: bad json', fetchedAt: null }) },
    });
    // when
    render(<App />);
    // then
    const warning = await screen.findByRole('status');
    const danger = await screen.findByRole('alert');
    expect(warning).toHaveAttribute('data-tone', 'warning');
    expect(warning).toHaveTextContent('reading state: state.json is unreadable');
    expect(danger).toHaveAttribute('data-tone', 'danger');
    expect(danger).toHaveTextContent('reading config: bad json');
    expect(warning.compareDocumentPosition(danger) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test('Dismiss hides the warnings and keeps the config error', async () => {
    // given
    fakeMaple({
      app: { warnings: () => Promise.resolve(['reading state: state.json is unreadable']) },
      config: { get: () => Promise.resolve({ data: null, error: 'reading config: bad json', fetchedAt: null }) },
    });
    render(<App />);
    const warning = await screen.findByRole('status');
    // when
    await userEvent.click(within(warning).getByRole('button', { name: 'Dismiss' }));
    // then
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    const danger = screen.getByRole('alert');
    expect(danger).toHaveTextContent('reading config: bad json');
    expect(within(danger).queryByRole('button', { name: 'Dismiss' })).not.toBeInTheDocument();
  });

  test('shows a red notice for every Xena reason', async () => {
    // given
    fakeMaple({
      app: {
        xenaStatus: () =>
          Promise.resolve({
            red: true,
            reasons: ['VM network is cut', '2 open alerts'],
            checkedAt: '2026-11-29T12:00:00.000Z',
          }),
      },
    });
    // when
    render(<App />);
    // then
    const notice = await screen.findByRole('alert');
    expect(notice).toHaveAttribute('data-tone', 'danger');
    expect(notice).toHaveTextContent('VM network is cut');
    expect(notice).toHaveTextContent('2 open alerts');
    expect(within(notice).queryByRole('button', { name: 'Dismiss' })).not.toBeInTheDocument();
  });

  test.each([
    { name: 'null', status: null },
    { name: 'not red', status: { red: false, reasons: [], checkedAt: '2026-11-29T12:00:00.000Z' } },
  ])('shows no Xena notice when the status is $name', async ({ status }) => {
    // given
    fakeMaple({ app: { xenaStatus: () => Promise.resolve(status) } });
    // when
    render(<App />);
    // then
    expect(await screen.findByText('No active sprint')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test('marks the window with a vibe stripe on a vibe build', async () => {
    // given
    fakeMaple({ app: { channel: () => Promise.resolve({ ...RELEASE_CHANNEL, channel: 'vibe' }) } });
    // when
    const { container } = render(<App />);
    // then
    await waitFor(() => {
      expect(container.firstElementChild).toHaveAttribute('data-channel', 'vibe');
    });
  });

  test('shows Home when warnings fail to load', async () => {
    // given
    fakeMaple({ app: { warnings: () => Promise.reject(new Error('invoking app:warnings: gone')) } });
    // when
    render(<App />);
    // then
    expect(await screen.findByText('No active sprint')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test('shows preflight problems and a config error in one banner', async () => {
    // given
    fakeMaple({
      config: { get: () => Promise.resolve({ data: null, error: 'reading config: bad json', fetchedAt: null }) },
      preflight: { run: () => Promise.resolve([{ tool: 'gh', message: 'gh is not installed' }]) },
    });
    // when
    render(<App />);
    // then
    const banner = await screen.findByRole('alert');
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(banner).toHaveAttribute('data-tone', 'danger');
    expect(banner).toHaveTextContent('gh is not installed');
    expect(banner).toHaveTextContent('reading config: bad json');
  });

  test('shows the active card tab', async () => {
    // given
    fakeMaple({
      tabs: {
        list: () =>
          Promise.resolve([
            {
              id: 't1',
              projectKey: 'BEAR',
              kind: 'card',
              cardKey: 'BEAR-1',
              sessionId: 's1',
              worktreePath: null,
              worktreePaths: [],
            },
          ]),
      },
    });
    render(<App />);
    await screen.findByTestId('home');
    // when
    useMaple.getState().activate('t1');
    // then
    expect(await screen.findByTestId('card-tab')).toHaveTextContent('BEAR-1');
  });
  test('keeps inactive card tabs mounted and hidden', async () => {
    // given
    fakeMaple({
      tabs: {
        list: () =>
          Promise.resolve([
            {
              id: 't1',
              projectKey: 'BEAR',
              kind: 'card',
              cardKey: 'BEAR-1',
              sessionId: 's1',
              worktreePath: null,
              worktreePaths: [],
            },
            {
              id: 't2',
              projectKey: 'BEAR',
              kind: 'card',
              cardKey: 'BEAR-2',
              sessionId: 's2',
              worktreePath: null,
              worktreePaths: [],
            },
          ]),
      },
    });
    render(<App />);
    await screen.findAllByTestId('card-tab');
    // when
    act(() => {
      useMaple.getState().activate('t1');
    });
    // then
    const tabs = screen.getAllByTestId('card-tab');
    expect(tabs).toHaveLength(2);
    expect(tabs[0]).toHaveTextContent('BEAR-1');
    expect(tabs[0]).toBeVisible();
    expect(tabs[1]).toHaveTextContent('BEAR-2');
    expect(tabs[1]).not.toBeVisible();
  });

  test('keeps Home mounted while a card tab is active', async () => {
    // given
    fakeMaple({
      tabs: {
        list: () =>
          Promise.resolve([
            {
              id: 't1',
              projectKey: 'BEAR',
              kind: 'card',
              cardKey: 'BEAR-1',
              sessionId: 's1',
              worktreePath: null,
              worktreePaths: [],
            },
          ]),
      },
    });
    render(<App />);
    await screen.findByTestId('home');
    // when
    act(() => {
      useMaple.getState().activate('t1');
    });
    // then
    expect(screen.getByTestId('card-tab')).toBeVisible();
    expect(screen.getByTestId('home')).toBeInTheDocument();
    expect(screen.getByTestId('home')).not.toBeVisible();
  });

  test.each([
    { kind: 'card' as const, healthyId: 't1', brokenId: 't9', healthyCard: 'BEAR-1', brokenCard: 'BEAR-9' },
    { kind: 'vault' as const, healthyId: 'v1', brokenId: 'v9', healthyCard: null, brokenCard: null },
  ])('a $kind tab that throws shows Reload tab while Home keeps working', async (row) => {
    // given
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const tab = (id: string, cardKey: string | null) => ({
      id,
      projectKey: 'BEAR',
      kind: row.kind,
      cardKey,
      sessionId: `s-${id}`,
      worktreePath: null,
      worktreePaths: [],
    });
    fakeMaple({
      tabs: {
        list: () => Promise.resolve([tab(row.healthyId, row.healthyCard), tab(row.brokenId, row.brokenCard)]),
      },
    });
    render(<App />);
    await screen.findByTestId('home');
    // when
    act(() => {
      useMaple.getState().activate(row.brokenId);
    });
    // then
    expect(await screen.findByRole('button', { name: 'Reload tab' })).toBeVisible();
    act(() => {
      useMaple.getState().activate(row.healthyId);
    });
    expect(await screen.findByTestId(`${row.kind}-tab`)).toBeVisible();
    expect(screen.getByRole('button', { name: 'Reload tab', hidden: true })).not.toBeVisible();
    expect(screen.getByTestId('home')).toBeInTheDocument();
  });

  test('shows the active vault tab', async () => {
    // given
    fakeMaple({
      tabs: {
        list: () =>
          Promise.resolve([
            {
              id: 'v1',
              projectKey: 'BEAR',
              kind: 'vault',
              cardKey: null,
              sessionId: 's1',
              worktreePath: null,
              worktreePaths: [],
            },
          ]),
      },
    });
    render(<App />);
    await screen.findByTestId('home');
    // when
    act(() => {
      useMaple.getState().activate('v1');
    });
    // then
    expect(await screen.findByTestId('vault-tab')).toBeVisible();
    expect(screen.getByTestId('home')).not.toBeVisible();
  });

  test('shows the Vibe tab when it is active', async () => {
    // given
    fakeMaple({
      tabs: {
        list: () =>
          Promise.resolve([
            {
              id: 'b1',
              projectKey: 'DIG',
              kind: 'vibe',
              cardKey: null,
              sessionId: 's1',
              name: 'Vibe: x',
              worktreePath: null,
              worktreePaths: [],
            },
          ]),
      },
    });
    render(<App />);
    await screen.findByTestId('home');
    // when
    act(() => {
      useMaple.getState().activate('b1');
    });
    // then
    expect(await screen.findByTestId('vibe-page')).toBeVisible();
    expect(screen.getByTestId('home')).not.toBeVisible();
  });

  test('shows the general sessions page with no session open', async () => {
    // given
    render(<App />);
    await screen.findByTestId('home');
    // when
    act(() => {
      useMaple.getState().openPage('general');
    });
    // then
    expect(await screen.findByTestId('general-page')).toBeVisible();
    expect(screen.getByTestId('home')).not.toBeVisible();
    expect(screen.getByTestId('vibe-page')).not.toBeVisible();
  });

  test('keeps Home mounted while a vault tab is active', async () => {
    // given
    fakeMaple({
      tabs: {
        list: () =>
          Promise.resolve([
            {
              id: 'v1',
              projectKey: 'BEAR',
              kind: 'vault',
              cardKey: null,
              sessionId: 's1',
              worktreePath: null,
              worktreePaths: [],
            },
          ]),
      },
    });
    render(<App />);
    await screen.findByTestId('home');
    // when
    act(() => {
      useMaple.getState().activate('v1');
    });
    // then
    expect(await screen.findByTestId('vault-tab')).toBeVisible();
    expect(screen.getByTestId('home')).toBeInTheDocument();
    expect(screen.getByTestId('home')).not.toBeVisible();
  });

  test('does not mount Home for projects never visited', async () => {
    // given
    const sprint = vi.fn(() => Promise.resolve({ data: null, error: null, fetchedAt: null }));
    fakeMaple({ jira: { sprint } });
    // when
    render(<App />);
    await screen.findByText('No active sprint');
    // then
    expect(screen.getAllByTestId('home')).toHaveLength(1);
    expect(sprint).not.toHaveBeenCalledWith('DIG');
  });

  test('unmounts Home for a project taken out of the config', async () => {
    // given
    fakeMaple();
    render(<App />);
    await screen.findByText('No active sprint');
    act(() => {
      useMaple.getState().selectProject('DIG');
    });
    expect(screen.getAllByTestId('home')).toHaveLength(2);
    const { data } = FAKE_CONFIG;
    // when
    act(() => {
      useMaple.setState({
        config: {
          ...FAKE_CONFIG,
          data: data && { ...data, projects: data.projects.filter((p) => p.jiraKey === 'DIG') },
        },
      });
    });
    // then
    expect(screen.getAllByTestId('home')).toHaveLength(1);
  });

  test('switching away and back keeps the same card tab', async () => {
    // given
    fakeMaple({
      tabs: {
        list: () =>
          Promise.resolve([
            {
              id: 't1',
              projectKey: 'BEAR',
              kind: 'card',
              cardKey: 'BEAR-1',
              sessionId: 's1',
              worktreePath: null,
              worktreePaths: [],
            },
            {
              id: 't2',
              projectKey: 'BEAR',
              kind: 'card',
              cardKey: 'BEAR-2',
              sessionId: 's2',
              worktreePath: null,
              worktreePaths: [],
            },
          ]),
      },
    });
    render(<App />);
    await screen.findByTestId('home');
    act(() => {
      useMaple.getState().activate('t1');
    });
    const before = await screen.findByText('BEAR-1', { selector: '[data-testid="card-tab"] *' });
    // when
    act(() => {
      useMaple.getState().activate('t2');
    });
    act(() => {
      useMaple.getState().activate(null);
    });
    act(() => {
      useMaple.getState().activate('t1');
    });
    // then
    expect(screen.getByText('BEAR-1', { selector: '[data-testid="card-tab"] *' })).toBe(before);
  });

  test('switching to a card tab and back keeps the same Home and planner session', async () => {
    // given
    const openPlanner = vi.fn((projectKey: string) =>
      Promise.resolve({
        id: `planner-${projectKey}`,
        projectKey,
        kind: 'planner' as const,
        cardKey: null,
        sessionId: `s-planner-${projectKey}`,
        worktreePath: null,
        worktreePaths: [],
      }),
    );
    fakeMaple({
      tabs: {
        openPlanner,
        list: () =>
          Promise.resolve([
            {
              id: 't1',
              projectKey: 'BEAR',
              kind: 'card',
              cardKey: 'BEAR-1',
              sessionId: 's1',
              worktreePath: null,
              worktreePaths: [],
            },
          ]),
      },
    });
    render(<App />);
    const before = await screen.findByTestId('home');
    // when
    act(() => {
      useMaple.getState().activate('t1');
    });
    act(() => {
      useMaple.getState().activate(null);
    });
    // then
    expect(screen.getByTestId('home')).toBe(before);
    expect(before).toBeVisible();
    expect(openPlanner).toHaveBeenCalledOnce();
  });

  test('switching to another project and back keeps the first Home', async () => {
    // given
    const openPlanner = vi.fn((projectKey: string) =>
      Promise.resolve({
        id: `planner-${projectKey}`,
        projectKey,
        kind: 'planner' as const,
        cardKey: null,
        sessionId: `s-planner-${projectKey}`,
        worktreePath: null,
        worktreePaths: [],
      }),
    );
    fakeMaple({ tabs: { openPlanner } });
    render(<App />);
    const bear = await screen.findByTestId('home');
    // when
    act(() => {
      useMaple.getState().selectProject('DIG');
    });
    act(() => {
      useMaple.getState().selectProject('BEAR');
    });
    // then
    const homes = screen.getAllByTestId('home');
    expect(homes).toHaveLength(2);
    expect(homes[0]).toBe(bear);
    expect(bear).toBeVisible();
    expect(homes[1]).not.toBeVisible();
    expect(openPlanner.mock.calls).toEqual([['BEAR'], ['DIG']]);
  });
});
