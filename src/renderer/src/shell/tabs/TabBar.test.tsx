import type { TabState } from '@shared/types/tabs/tabState';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useMaple } from '@renderer/store';
import { FAKE_CONFIG, fakeMaple } from '@renderer/testing/fakeMaple';
import { TabBar } from './TabBar';
import css from './TabBar.module.css?raw';

const tab = (id: string, projectKey: string, kind: TabState['kind'], cardKey: string | null): TabState => ({
  id,
  projectKey,
  kind,
  cardKey,
  sessionId: `s-${id}`,
  worktreePath: null,
  worktreePaths: [],
});

describe('TabBar', () => {
  beforeEach(() => {
    fakeMaple();
    useMaple.setState(useMaple.getInitialState(), true);
    useMaple.setState({
      config: FAKE_CONFIG,
      projectKey: 'BEAR',
      tabs: [
        tab('t1', 'BEAR', 'card', 'BEAR-1'),
        tab('t2', 'BEAR', 'card', 'BEAR-2'),
        tab('t3', 'BEAR', 'planner', null),
        tab('t4', 'DIG', 'card', 'DIG-1'),
      ],
    });
  });

  test('shows Home and the selected project card tabs only', () => {
    // given
    render(<TabBar />);
    // when
    const labels = screen.getAllByRole('tab').map((t) => t.textContent);
    // then
    expect(labels).toEqual(['Home', 'Vaults', 'Vibes', 'Sessions', 'BEAR-1', 'BEAR-2']);
    const inbox = screen.getByRole('button', { name: /^Inbox/ });
    expect(within(screen.getByRole('tablist')).queryByRole('button', { name: /^Inbox/ })).not.toBeInTheDocument();
    expect(inbox.compareDocumentPosition(screen.getByRole('button', { name: /^Project/ }))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  test('shows Beta as a pinned tab in every project and never among the card tabs', () => {
    // given
    useMaple.setState({ tabs: [...useMaple.getState().tabs, tab('b1', 'DIG', 'beta', null)] });
    render(<TabBar />);
    // when
    const labels = screen.getAllByRole('tab').map((t) => t.textContent);
    // then
    expect(labels).toEqual(['Home', 'Vaults', 'Vibes', 'Sessions', 'BEAR-1', 'BEAR-2']);
  });

  test.each([
    { kind: 'beta', label: 'Vibes' },
    { kind: 'general', label: 'Sessions' },
  ] as const)('$label with no open session shows its page', async ({ kind, label }) => {
    // given
    const openPage = vi.fn();
    const openList = vi.fn(() => Promise.resolve(null));
    fakeMaple({ tabs: { openList } });
    useMaple.setState({ openPage });
    render(<TabBar />);
    // when
    await userEvent.click(screen.getByRole('tab', { name: label }));
    // then
    expect(openList).toHaveBeenCalledWith(kind, 'BEAR');
    await waitFor(() => {
      expect(openPage).toHaveBeenCalledWith(kind);
    });
  });

  test('the shown page is the selected pinned tab', () => {
    // given
    useMaple.setState({ page: 'general' });
    render(<TabBar />);
    // when
    const sessions = screen.getByRole('tab', { name: 'Sessions' });
    // then
    expect(sessions).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Home' })).toHaveAttribute('aria-selected', 'false');
  });

  test.each(['Vibes', 'Sessions'])('%s shows no dot, since it holds many sessions', (name) => {
    // given
    const base = { sessionAlive: true, exitCode: null, resumeFailed: false, sync: null };
    useMaple.setState({
      tabs: [...useMaple.getState().tabs, tab('b1', 'BEAR', 'beta', null), tab('g1', 'BEAR', 'general', null)],
      statuses: {
        b1: { ...base, tabId: 'b1', dot: 'waiting' },
        g1: { ...base, tabId: 'g1', dot: 'waiting' },
      },
    });
    render(<TabBar />);
    // when
    const pinned = screen.getByRole('tab', { name });
    // then
    expect(within(pinned).queryByRole('img')).not.toBeInTheDocument();
  });

  test('a failed Beta open shows the error', async () => {
    // given
    const activate = vi.fn();
    const openList = vi.fn(() => Promise.reject(new Error('resuming vibe session: x is not a vibe session')));
    fakeMaple({ tabs: { openList } });
    useMaple.setState({ activate });
    render(<TabBar />);
    // when
    await userEvent.click(screen.getByRole('tab', { name: 'Vibes' }));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent('resuming vibe session: x is not a vibe session');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(activate).not.toHaveBeenCalled();
  });

  test('Beta with a session activates the beta tab', async () => {
    // given
    const activate = vi.fn();
    const openList = vi.fn(() => Promise.resolve(tab('b1', 'BEAR', 'beta', null)));
    fakeMaple({ tabs: { openList } });
    useMaple.setState({ activate });
    render(<TabBar />);
    // when
    await userEvent.click(screen.getByRole('tab', { name: 'Vibes' }));
    // then
    await waitFor(() => {
      expect(activate).toHaveBeenCalledWith('b1');
    });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('clicking Vibe returns to the beta session shown last', async () => {
    // given
    const activate = vi.fn();
    const beta = [tab('b1', 'BEAR', 'beta', null), tab('b2', 'BEAR', 'beta', null)];
    useMaple.setState({ activate, pageTabs: { beta: 'b2' }, tabs: [...useMaple.getState().tabs, ...beta] });
    render(<TabBar />);
    // when
    await userEvent.click(screen.getByRole('tab', { name: 'Vibes' }));
    // then
    expect(activate).toHaveBeenCalledWith('b2');
  });

  test('clicking Beta activates the open beta tab of another project without opening another', async () => {
    // given
    const activate = vi.fn();
    const openList = vi.fn();
    fakeMaple({ tabs: { openList } });
    useMaple.setState({ activate, tabs: [...useMaple.getState().tabs, tab('b1', 'DIG', 'beta', null)] });
    render(<TabBar />);
    // when
    await userEvent.click(screen.getByRole('tab', { name: 'Vibes' }));
    // then
    expect(activate).toHaveBeenCalledWith('b1');
    expect(openList).not.toHaveBeenCalled();
  });

  test('opening the project menu closes the inbox', async () => {
    // given
    render(<TabBar />);
    await userEvent.click(screen.getByRole('button', { name: /^Inbox/ }));
    await screen.findByText('Nothing needs you');
    // when
    await userEvent.click(screen.getByRole('button', { name: /^Project/ }));
    // then
    expect(screen.getByRole('menu')).toBeInTheDocument();
    expect(screen.queryByText('Nothing needs you')).not.toBeInTheDocument();
  });

  test('opening the inbox closes the project menu', async () => {
    // given
    render(<TabBar />);
    await userEvent.click(screen.getByRole('button', { name: /^Project/ }));
    // when
    await userEvent.click(screen.getByRole('button', { name: /^Inbox/ }));
    // then
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  test('shows a Vaults tab after Home', () => {
    // given
    render(<TabBar />);
    // when
    const labels = screen.getAllByRole('tab').map((t) => t.textContent);
    // then
    expect(labels).toEqual(['Home', 'Vaults', 'Vibes', 'Sessions', 'BEAR-1', 'BEAR-2']);
  });

  test('clicking Vault opens the project vault tab and activates it', async () => {
    // given
    const activate = vi.fn();
    const openVault = vi.fn(() => Promise.resolve(tab('vault-BEAR', 'BEAR', 'vault', null)));
    fakeMaple({ tabs: { openVault } });
    useMaple.setState({ activate });
    render(<TabBar />);
    // when
    await userEvent.click(screen.getByRole('tab', { name: 'Vaults' }));
    // then
    expect(openVault).toHaveBeenCalledWith('BEAR');
    expect(activate).toHaveBeenCalledWith('vault-BEAR');
  });

  test('clicking Vault activates an open vault tab without opening another', async () => {
    // given
    const activate = vi.fn();
    const openVault = vi.fn();
    fakeMaple({ tabs: { openVault } });
    useMaple.setState({
      activate,
      tabs: [...useMaple.getState().tabs, tab('v1', 'BEAR', 'vault', null), tab('v2', 'DIG', 'vault', null)],
    });
    render(<TabBar />);
    // when
    await userEvent.click(screen.getByRole('tab', { name: 'Vaults' }));
    // then
    expect(activate).toHaveBeenCalledWith('v1');
    expect(openVault).not.toHaveBeenCalled();
  });

  test('clicking Vaults activates the vault tab another project opened', async () => {
    // given
    const activate = vi.fn();
    const openVault = vi.fn();
    fakeMaple({ tabs: { openVault } });
    useMaple.setState({ activate, tabs: [...useMaple.getState().tabs, tab('v2', 'DIG', 'vault', null)] });
    render(<TabBar />);
    // when
    await userEvent.click(screen.getByRole('tab', { name: 'Vaults' }));
    // then
    expect(activate).toHaveBeenCalledWith('v2');
    expect(openVault).not.toHaveBeenCalled();
  });

  test('an open vault tab shows no dot and no close button while its session works', () => {
    // given
    useMaple.setState({
      activeTabId: 'p1',
      tabs: [...useMaple.getState().tabs, tab('p1', 'BEAR', 'vault', null)],
      statuses: {
        p1: { tabId: 'p1', dot: 'working', sessionAlive: true, exitCode: null, resumeFailed: false, sync: null },
      },
    });
    // when
    render(<TabBar />);
    // then
    const pinned = screen.getByRole('tab', { name: 'Vaults' });
    expect(pinned.querySelector('[data-dot]')).toBeNull();
    expect(pinned).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('button', { name: 'Close Vaults' })).not.toBeInTheDocument();
  });

  test('tabs and their close buttons are ghost buttons', () => {
    // given
    render(<TabBar />);
    // when
    const buttons = [...screen.getAllByRole('tab'), ...screen.getAllByRole('button', { name: /^Close / })];
    // then
    expect(buttons.length).toBeGreaterThan(4);
    expect(buttons.filter((b) => b.getAttribute('data-variant') !== 'ghost')).toEqual([]);
  });

  test('pinned tabs sit before the divider and card tabs after it', () => {
    // given
    const pinned = ['Home', 'Vaults', 'Vibes', 'Sessions'];
    // when
    render(<TabBar />);
    // then
    const divider = screen.getByTestId('pinned-divider');
    const tabs = screen.getAllByRole('tab');
    const before = tabs.filter((t) => t.compareDocumentPosition(divider) === Node.DOCUMENT_POSITION_FOLLOWING);
    expect(before.map((t) => t.textContent)).toEqual(pinned);
    expect(divider.compareDocumentPosition(screen.getByRole('tab', { name: 'BEAR-1' }))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  test('the Close tab confirm is danger', async () => {
    // given
    fakeMaple({ tabs: { close: () => Promise.resolve({ closed: false, needsConfirm: true }) } });
    useMaple.setState({ tabs: [...useMaple.getState().tabs, tab('v1', 'BEAR', 'vault', null)] });
    render(<TabBar />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Close BEAR-2' }));
    // then
    const dialog = await screen.findByRole('dialog', { name: 'Close tab?' });
    expect(within(dialog).getByRole('button', { name: 'Close' })).toHaveAttribute('data-variant', 'danger');
  });

  test('the Close tab confirm names the listed session that will end', () => {
    // given
    const vibe = { ...tab('b1', 'BEAR', 'beta', null), name: 'Vibe: one' };
    useMaple.setState({ tabs: [...useMaple.getState().tabs, vibe], confirmClose: 'b1' });
    // when
    render(<TabBar />);
    // then
    expect(screen.getByRole('dialog')).toHaveTextContent('Vibe: one is still working. Close anyway?');
  });

  test('the Close tab confirm shows Closing… while it runs and the error when it fails', async () => {
    // given
    let fail: (err: Error) => void = () => undefined;
    const closeTab = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          fail = reject;
        }),
    );
    const vibe = { ...tab('b1', 'BEAR', 'beta', null), name: 'Vibe: one' };
    useMaple.setState({ tabs: [...useMaple.getState().tabs, vibe], confirmClose: 'b1', closeTab });
    render(<TabBar />);
    // when
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
    const closing = within(screen.getByRole('dialog')).getByRole('button', { name: 'Closing…' });
    fail(new Error('closing tab: tmux is gone'));
    // then
    expect(closeTab).toHaveBeenCalledWith('b1', true);
    expect(closing).toBeDisabled();
    expect(await screen.findByRole('alert')).toHaveTextContent('closing tab: tmux is gone');
  });

  test('clicking Vault again clears the failure', async () => {
    // given
    const openVault = vi
      .fn()
      .mockRejectedValueOnce(new Error("reading vaults: anchorhold is not installed or not on Maple's PATH"))
      .mockResolvedValueOnce(tab('vault-BEAR', 'BEAR', 'vault', null));
    fakeMaple({ tabs: { openVault } });
    useMaple.setState({ activate: vi.fn() });
    render(<TabBar />);
    await userEvent.click(screen.getByRole('tab', { name: 'Vaults' }));
    await screen.findByRole('alert');
    // when
    await userEvent.click(screen.getByRole('tab', { name: 'Vaults' }));
    // then
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  test('shows why the Vault tab failed to open', async () => {
    // given
    const activate = vi.fn();
    const reason = "reading vaults: anchorhold is not installed or not on Maple's PATH";
    const openVault = vi.fn(() =>
      Promise.reject(new Error(`Error invoking remote method 'tabs:openVault': Error: ${reason}`)),
    );
    fakeMaple({ tabs: { openVault } });
    useMaple.setState({ activate });
    render(<TabBar />);
    // when
    await userEvent.click(screen.getByRole('tab', { name: 'Vaults' }));
    // then
    expect(await screen.findByRole('alert')).toHaveTextContent(new RegExp(`^${reason}$`));
    expect(activate).not.toHaveBeenCalled();
  });

  test.each([
    { activeTabId: null, selected: 'Home' },
    { activeTabId: 't2', selected: 'BEAR-2' },
  ])('marks $selected as the selected tab', ({ activeTabId, selected }) => {
    // given
    useMaple.setState({ activeTabId });
    // when
    render(<TabBar />);
    // then
    const marked = screen.getAllByRole('tab', { selected: true }).map((t) => t.textContent);
    expect(marked).toEqual([selected]);
  });

  test('clicking a tab activates it', async () => {
    // given
    const activate = vi.fn();
    useMaple.setState({ activate });
    render(<TabBar />);
    // when
    await userEvent.click(screen.getByRole('tab', { name: 'BEAR-2' }));
    await userEvent.click(screen.getByRole('tab', { name: 'Home' }));
    // then
    expect(activate.mock.calls).toEqual([['t2'], [null]]);
  });

  test.each([
    { dot: 'working' as const, label: 'Working' },
    { dot: 'waiting' as const, label: 'Needs you' },
    { dot: 'ready' as const, label: 'Ready for review' },
    { dot: 'merged' as const, label: 'Merged' },
    { dot: 'limited' as const, label: 'Waiting for usage reset' },
    { dot: 'idle' as const, label: 'Idle' },
  ])('shows a $dot dot labeled $label', ({ dot, label }) => {
    // given
    useMaple.setState({
      statuses: { t2: { tabId: 't2', dot, sessionAlive: true, exitCode: null, resumeFailed: false, sync: null } },
    });
    // when
    render(<TabBar />);
    // then
    const img = within(screen.getByRole('tab', { name: /BEAR-2/ })).getByRole('img', { name: label });
    expect(img).toHaveAttribute('data-dot', dot);
    expect(img).not.toHaveAttribute('title');
  });

  test('names a hovered dot with a themed tooltip instead of the native one', () => {
    // given
    const hover = /\.dot:hover::after \{([^}]*)\}/;
    // when
    const tooltip = hover.exec(css)?.[1] ?? '';
    // then
    expect(tooltip).toMatch(/content: attr\(aria-label\)/);
    expect(tooltip).toMatch(/border: 1px solid var\(--border\)/);
    expect(tooltip).toMatch(/z-index: var\(--z-menu\)/);
  });

  test.each([
    ['working', '--text'],
    ['waiting', '--accent-strong'],
    ['ready', '--success'],
    ['merged', '--merged'],
    ['limited', '--limited'],
    ['idle', '--idle'],
  ])('colors the %s dot with %s', (dot, token) => {
    // given
    const rule = new RegExp(`\\.dot\\[data-dot='${dot}'\\] \\{\\s*background: var\\(${token}\\)`);
    // when
    const matched = rule.test(css);
    // then
    expect(matched).toBe(true);
  });

  test('pulses the working dot only when motion is allowed', () => {
    // given
    const mediaBlock = /@media \(prefers-reduced-motion: no-preference\) \{([\s\S]*?)\n\}/;
    // when
    const media = mediaBlock.exec(css)?.[1] ?? '';
    const working = /\.dot\[data-dot='working'\] \{([^}]*)\}/.exec(media)?.[1] ?? '';
    // then
    expect(working).toMatch(/animation: pulse /);
    expect(css).toMatch(/@keyframes pulse \{/);
    expect(css.replace(mediaBlock, '')).not.toMatch(/animation:/);
  });

  test.each([
    { sync: 'queued' as const, label: 'Sync queued' },
    { sync: 'syncing' as const, label: 'Syncing with main' },
  ])('shows a $label badge on a card tab whose sync is $sync', ({ sync, label }) => {
    // given
    useMaple.setState({
      statuses: { t1: { tabId: 't1', dot: 'working', sessionAlive: true, exitCode: null, resumeFailed: false, sync } },
    });
    // when
    render(<TabBar />);
    // then
    expect(within(screen.getByRole('tab', { name: /BEAR-1/ })).getByLabelText(label)).toBeInTheDocument();
  });

  test('shows no sync badge when sync is null', () => {
    // given
    useMaple.setState({
      statuses: {
        t1: { tabId: 't1', dot: 'working', sessionAlive: true, exitCode: null, resumeFailed: false, sync: null },
      },
    });
    // when
    render(<TabBar />);
    // then
    expect(screen.queryByLabelText(/sync/i)).not.toBeInTheDocument();
  });

  test('shows no dot on Home or on a tab without a status', () => {
    // given
    useMaple.setState({
      statuses: {
        t2: { tabId: 't2', dot: 'ready', sessionAlive: true, exitCode: null, resumeFailed: false, sync: null },
      },
    });
    // when
    render(<TabBar />);
    // then
    const dots = screen.getAllByRole('tab').map((t) => t.querySelector('[data-dot]')?.getAttribute('data-dot') ?? null);
    expect(dots).toEqual([null, null, null, null, null, 'ready']);
  });

  test('shows a close button beside each card tab only', () => {
    // given
    render(<TabBar />);
    // when
    const buttons = screen.getAllByRole('button', { name: /^Close / }).map((b) => b.getAttribute('aria-label'));
    // then
    expect(buttons).toEqual(['Close BEAR-1', 'Close BEAR-2']);
  });

  test('closing an idle tab closes it without asking', async () => {
    // given
    const close = vi.fn(() => Promise.resolve({ closed: true, needsConfirm: false }));
    fakeMaple({ tabs: { close } });
    render(<TabBar />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Close BEAR-2' }));
    // then
    expect(close).toHaveBeenCalledWith('t2', false);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test.each([
    {
      choice: 'Close',
      calls: [
        ['t2', false],
        ['t2', true],
      ],
    },
    { choice: 'Cancel', calls: [['t2', false]] },
  ])('choosing $choice when a working tab asks to confirm', async ({ choice, calls }) => {
    // given
    const close = vi.fn((_id: string, force: boolean) => Promise.resolve({ closed: force, needsConfirm: !force }));
    fakeMaple({ tabs: { close } });
    render(<TabBar />);
    await userEvent.click(screen.getByRole('button', { name: 'Close BEAR-2' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('BEAR-2 is still working. Close anyway?');
    // when
    await userEvent.click(within(dialog).getByRole('button', { name: choice }));
    // then
    expect(close.mock.calls).toEqual(calls);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('a closing tab shows busy on its close button and the error when it fails', async () => {
    // given
    let fail: (err: Error) => void = () => undefined;
    const closeTab = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          fail = reject;
        }),
    );
    useMaple.setState({ closeTab });
    render(<TabBar />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Close BEAR-2' }));
    // then
    const close = screen.getByRole('button', { name: 'Close BEAR-2' });
    expect(close).toBeDisabled();
    expect(close).toHaveAttribute('aria-busy', 'true');
    // when
    fail(new Error('closing tab: boom'));
    // then
    expect(await screen.findByText('closing tab: boom')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Close BEAR-2' })).toBeEnabled();
  });

  test('closing a tab does not activate it', async () => {
    // given
    const activate = vi.fn();
    useMaple.setState({ activate });
    render(<TabBar />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Close BEAR-2' }));
    // then
    expect(activate).not.toHaveBeenCalled();
  });

  test('has no Report button', () => {
    // given
    render(<TabBar />);
    // when
    const report = screen.queryByRole('button', { name: 'Report' });
    // then
    expect(report).not.toBeInTheDocument();
  });

  test('card tab close buttons show their shortcut', () => {
    // given
    render(<TabBar />);
    // when
    const close = screen.getByRole('button', { name: 'Close BEAR-1' });
    // then
    expect(close).toHaveAttribute('title', 'Close (Ctrl+Shift+W)');
    expect(close).toHaveAttribute('aria-keyshortcuts', 'Control+Shift+W');
  });
});
