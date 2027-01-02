import type { MapleApi } from '@shared/api/mapleApi';
import type { ListKind } from '@shared/types/sessionList/listKind';
import type { ListedSession } from '@shared/types/sessionList/listedSession';
import type { TabState } from '@shared/types/tabs/tabState';
import type { Dot } from '@shared/types/tabs/dot';
import type { TabStatus } from '@shared/types/tabs/tabStatus';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useMaple } from '@renderer/store';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import { SessionsPage } from './SessionsPage';

vi.mock('@renderer/claude/ClaudePane', () => ({
  ClaudePane: ({ tabId, focusRequest }: { tabId: string; focusRequest?: number }) => (
    <div data-testid="claude-pane" data-focus={focusRequest ?? 0}>
      {tabId}
    </div>
  ),
}));

function listedTab(id: string, sessionId: string, name: string, kind: ListKind = 'vibe'): TabState {
  return { id, projectKey: 'BEAR', kind, cardKey: null, sessionId, name, worktreePath: null, worktreePaths: [] };
}

const status = (tabId: string, dot: TabStatus['dot']): TabStatus => ({
  tabId,
  dot,
  sessionAlive: true,
  exitCode: null,
  resumeFailed: false,
  sync: null,
});

const second = listedTab('tab-2', 'b-2', 'Vibe: second');
const third = listedTab('tab-3', 'b-3', 'Vibe: third');

const sessions: ListedSession[] = [
  { sessionId: 'b-3', name: 'Vibe: third', startedAt: Date.UTC(2026, 11, 19, 12), tabId: 'tab-3', closedAt: null },
  { sessionId: 'b-2', name: 'Vibe: second', startedAt: Date.UTC(2026, 11, 18, 12), tabId: 'tab-2', closedAt: null },
  { sessionId: 'b-1', name: 'Vibe: first', startedAt: Date.UTC(2026, 11, 17, 12), tabId: null, closedAt: 5 },
];

const merge: ListedSession = {
  sessionId: 'b-0',
  name: 'Vibe: Merge main abc1234',
  startedAt: Date.UTC(2026, 11, 16, 12),
  tabId: null,
  closedAt: 4,
};

function setup(tabs: Partial<MapleApi['tabs']> = {}, kind: ListKind = 'vibe') {
  const sessionList = vi.fn(() => Promise.resolve({ current: 'b-2', sessions }));
  const startListed = vi.fn(() => Promise.resolve(listedTab('tab-4', 'b-4', 'Vibe: fourth')));
  const resumeListed = vi.fn(() => Promise.resolve(listedTab('tab-1', 'b-1', 'Vibe: first')));
  fakeMaple({ tabs: { sessionList, startListed, resumeListed, ...tabs } });
  const activate = vi.fn();
  const closeTab = vi.fn(() => Promise.resolve());
  useMaple.setState(useMaple.getInitialState(), true);
  useMaple.setState({ projectKey: 'BEAR', activate, closeTab });
  const { rerender } = render(<SessionsPage kind={kind} active={second} tabs={[second, third]} />);
  return { sessionList, startListed, resumeListed, activate, closeTab, rerender };
}

describe('SessionsPage', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  test('lists open sessions first, then closed ones, with the shown one marked', async () => {
    // given
    setup();
    // when
    const nav = screen.getByRole('navigation', { name: 'Vibemode sessions' });
    // then
    const current = await within(nav).findByRole('button', { name: 'second' });
    expect(current).toHaveAttribute('aria-current', 'true');
    const names = within(nav)
      .getAllByRole('button', { name: /^(first|second|third)/ })
      .map((b) => b.firstChild?.textContent);
    expect(names).toEqual(['third', 'second', 'first']);
    expect(current).toHaveAccessibleDescription(new Date(sessions[1].startedAt).toLocaleDateString());
    expect(within(nav).getByRole('button', { name: 'New vibe' })).toBeVisible();
    expect(within(nav).getByRole('heading', { name: 'Running vibes' })).toBeVisible();
    expect(within(nav).getByRole('heading', { name: 'Closed vibes' })).toBeVisible();
    const warning = within(nav).getByText('Changes land in Vibemode right away. Nothing here is reviewed.');
    expect(warning).toBeVisible();
    expect(warning.closest('[role="status"]')).toHaveAttribute('data-tone', 'warning');
    expect(warning.compareDocumentPosition(current) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test('with every session closed there is no Running heading', async () => {
    // given
    const { rerender } = setup();
    // when
    rerender(<SessionsPage kind="vibe" active={null} tabs={[]} />);
    // then
    const nav = screen.getByRole('navigation', { name: 'Vibemode sessions' });
    expect(await within(nav).findByRole('heading', { name: 'Closed vibes' })).toBeVisible();
    expect(within(nav).queryByRole('heading', { name: 'Running vibes' })).not.toBeInTheDocument();
  });

  test('picking an open session shows it without resuming anything', async () => {
    // given
    const { activate, resumeListed } = setup();
    // when
    await userEvent.click(await screen.findByRole('button', { name: /^third/ }));
    // then
    expect(activate).toHaveBeenCalledWith('tab-3');
    expect(resumeListed).not.toHaveBeenCalled();
  });

  test('picking an open session asks its pane for the cursor every time', async () => {
    // given
    setup();
    const pane = () => screen.getAllByTestId('claude-pane').find((p) => p.textContent === 'tab-3');
    // when
    await userEvent.click(await screen.findByRole('button', { name: /^third/ }));
    const first = pane()?.dataset.focus;
    await userEvent.click(screen.getByRole('button', { name: /^third/ }));
    // then
    expect(first).toBe('1');
    expect(pane()?.dataset.focus).toBe('2');
  });

  test('a resumed closed session gets the cursor once its pane opens', async () => {
    // given
    const { rerender } = setup();
    // when
    await userEvent.click(await screen.findByRole('button', { name: /^first/ }));
    const first = listedTab('tab-1', 'b-1', 'Vibe: first');
    rerender(<SessionsPage kind="vibe" active={first} tabs={[second, third, first]} />);
    // then
    await waitFor(() => {
      expect(screen.getAllByTestId('claude-pane').map((p) => p.dataset.focus)).toEqual(['0', '0', '1']);
    });
  });

  test('picking a closed session resumes it and shows its tab', async () => {
    // given
    const { activate, resumeListed } = setup();
    // when
    await userEvent.click(await screen.findByRole('button', { name: /^first/ }));
    // then
    expect(resumeListed).toHaveBeenCalledWith('vibe', 'BEAR', 'b-1');
    await waitFor(() => {
      expect(activate).toHaveBeenCalledWith('tab-1');
    });
  });

  test('Close asks first and names the session', async () => {
    // given
    const { closeTab } = setup();
    // when
    await userEvent.click(await screen.findByRole('button', { name: 'Close third' }));
    // then
    const dialog = screen.getByRole('dialog', { name: 'Close third?' });
    expect(dialog).toHaveTextContent('The session ends. You can resume it later from the closed list.');
    expect(within(dialog).getByRole('button', { name: 'Close session' })).toHaveAttribute('data-variant', 'danger');
    expect(screen.getByRole('button', { name: 'Close third' })).toHaveTextContent(/^×$/);
    expect(closeTab).not.toHaveBeenCalled();
  });

  test('cancelling Close keeps the session', async () => {
    // given
    const { closeTab } = setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Close third' }));
    // when
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Cancel' }));
    // then
    expect(closeTab).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Close third' })).toBeEnabled();
  });

  test('Close closes only that session', async () => {
    // given
    const { closeTab } = setup();
    await userEvent.click(await screen.findByRole('button', { name: 'Close third' }));
    // when
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close session' }));
    // then
    expect(closeTab).toHaveBeenCalledWith('tab-3', false);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Close first' })).not.toBeInTheDocument();
  });

  test('Close shows Closing… while it runs and the error when it fails', async () => {
    // given
    let fail: (err: Error) => void = () => undefined;
    const { closeTab } = setup();
    closeTab.mockImplementationOnce(
      () =>
        new Promise<void>((_resolve, reject) => {
          fail = reject;
        }),
    );
    await userEvent.click(await screen.findByRole('button', { name: 'Close third' }));
    // when
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close session' }));
    const closing = screen.getByRole('button', { name: 'Close third' });
    fail(new Error('closing tab: tmux is gone'));
    // then
    expect(closing).toHaveTextContent('Closing…');
    expect(closing).toBeDisabled();
    expect(await screen.findByText('closing tab: tmux is gone')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Close third' })).toBeEnabled();
  });

  test('an open session shows its status as a dot before its name', async () => {
    // given
    const base = { sessionAlive: true, exitCode: null, resumeFailed: false, sync: null };
    setup();
    // when
    act(() => {
      useMaple.setState({ statuses: { 'tab-3': { ...base, tabId: 'tab-3', dot: 'working' } } });
    });
    // then
    const third = await screen.findByRole('button', { name: /^third/ });
    const first = screen.getByRole('button', { name: /^first/ });
    const row = third.parentElement;
    expect(row).not.toBeNull();
    expect(within(row ?? document.body).getByRole('img', { name: 'Working' })).toBeInTheDocument();
    expect(within(first.parentElement ?? document.body).queryByRole('img')).not.toBeInTheDocument();
    const second = screen.getByRole('button', { name: 'second' });
    expect(within(second.parentElement ?? document.body).queryByRole('img')).not.toBeInTheDocument();
    expect(third).toHaveAccessibleDescription(new Date(sessions[0].startedAt).toLocaleDateString());
    expect(first).toHaveAccessibleDescription(new Date(sessions[2].startedAt).toLocaleDateString());
  });

  test('keeps a pane for every open session and shows only the active one', () => {
    // given
    setup();
    // when
    const panes = screen.getAllByTestId('claude-pane');
    // then
    expect(panes.map((p) => p.textContent)).toEqual(['tab-2', 'tab-3']);
    expect(panes.filter((p) => p.closest('[hidden]') === null).map((p) => p.textContent)).toEqual(['tab-2']);
  });

  test.each([
    { kind: 'vibe' as const, empty: 'Pick a vibe or start a new one' },
    { kind: 'general' as const, empty: 'Pick a session or start a new one' },
  ])('with no active $kind session asks to pick or start one', ({ kind, empty }) => {
    // given
    const { rerender } = setup({}, kind);
    // when
    rerender(<SessionsPage kind={kind} active={null} tabs={[second, third]} />);
    // then
    expect(screen.getByText(empty)).toBeVisible();
    expect(screen.getAllByTestId('claude-pane').every((p) => p.closest('[hidden]') !== null)).toBe(true);
  });

  test('New session starts a session in this list and shows it', async () => {
    // given
    const { startListed, activate } = setup({}, 'general');
    await screen.findByRole('button', { name: /first/ });
    // when
    await userEvent.click(screen.getByRole('button', { name: 'New session' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Session name' }), 'ideas{Enter}');
    // then
    expect(startListed).toHaveBeenCalledWith('general', 'BEAR', 'ideas');
    await waitFor(() => {
      expect(activate).toHaveBeenCalledWith('tab-4');
    });
    expect(screen.queryByRole('textbox', { name: 'Session name' })).not.toBeInTheDocument();
  });

  test('a new session gets the cursor once its pane opens, and other panes do not', async () => {
    // given
    const { rerender } = setup({}, 'general');
    await screen.findByRole('button', { name: /first/ });
    // when
    await userEvent.click(screen.getByRole('button', { name: 'New session' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Session name' }), 'ideas{Enter}');
    const fourth = listedTab('tab-4', 'b-4', 'Session: ideas', 'general');
    rerender(<SessionsPage kind="general" active={fourth} tabs={[second, third, fourth]} />);
    // then
    await waitFor(() => {
      expect(screen.getAllByTestId('claude-pane').map((p) => [p.textContent, p.dataset.focus])).toEqual([
        ['tab-2', '0'],
        ['tab-3', '0'],
        ['tab-4', '1'],
      ]);
    });
  });

  test('the general page heads Running and Closed sessions, says what they are, and shows no Session: prefix', async () => {
    // given
    setup({}, 'general');
    const nav = screen.getByRole('navigation', { name: 'General sessions' });
    // when
    await userEvent.click(within(nav).getByRole('button', { name: 'New session' }));
    // then
    expect(await within(nav).findByRole('heading', { name: 'Running sessions' })).toBeVisible();
    expect(within(nav).getByRole('heading', { name: 'Closed sessions' })).toBeVisible();
    expect(within(nav).queryByText('Session:')).not.toBeInTheDocument();
    const about = within(nav).getByText('Claude sessions in your home folder, not tied to a card or repo.');
    expect(about).toBeVisible();
    expect(about.closest('[data-tone]')).toBeNull();
    expect(within(nav).queryByRole('status')).not.toBeInTheDocument();
  });

  test('Promote at the foot of the list runs /promote in the vibe being viewed', async () => {
    // given
    setup();
    const sendPrompt = vi.fn();
    window.maple.session.sendPrompt = sendPrompt;
    const nav = screen.getByRole('navigation', { name: 'Vibemode sessions' });
    // when
    await userEvent.click(within(nav).getByRole('button', { name: 'Promote' }));
    // then
    expect(sendPrompt).toHaveBeenCalledWith('tab-2', '/promote');
    expect(
      within(nav).getByText('Groups Vibemode work not yet on main by feature and files cards for the ones you pick.'),
    ).toBeVisible();
  });

  test('Promote is disabled with a reason when no vibe is shown', () => {
    // given
    const { rerender } = setup();
    // when
    rerender(<SessionsPage kind="vibe" active={null} tabs={[second, third]} />);
    // then
    expect(screen.getByRole('button', { name: 'Promote' })).toBeDisabled();
    expect(screen.getByText('Open a vibe to promote from it')).toBeVisible();
  });

  test('the general page has no Promote button', () => {
    // when
    setup({}, 'general');
    // then
    expect(screen.queryByRole('button', { name: 'Promote' })).not.toBeInTheDocument();
  });

  test('a failed resume shows the error and leaves the rows enabled', async () => {
    // given
    setup({ resumeListed: vi.fn(() => Promise.reject(new Error('resuming vibe session: no VM'))) });
    // when
    await userEvent.click(await screen.findByRole('button', { name: /^first/ }));
    // then
    expect(await screen.findByText('resuming vibe session: no VM')).toBeVisible();
    expect(screen.getByRole('button', { name: /^first/ })).toBeEnabled();
  });

  test('the rows are disabled and the picked one says Opening… while a resume runs', async () => {
    // given
    setup({ resumeListed: vi.fn(() => new Promise<never>(() => undefined)) });
    // when
    await userEvent.click(await screen.findByRole('button', { name: /^first/ }));
    // then
    const nav = screen.getByRole('navigation', { name: 'Vibemode sessions' });
    expect(within(nav).getByRole('button', { name: /Opening…/ })).toBeDisabled();
    expect(within(nav).getByRole('button', { name: /^second/ })).toBeDisabled();
  });

  test('a failed start shows the error', async () => {
    // given
    setup({ startListed: vi.fn(() => Promise.reject(new Error('starting session: no VM'))) });
    await userEvent.click(screen.getByRole('button', { name: 'New vibe' }));
    // when
    await userEvent.type(screen.getByRole('textbox', { name: 'Session name' }), 'x{Enter}');
    // then
    expect(await screen.findByText('starting session: no VM')).toBeVisible();
  });

  test('refetches the list when the open sessions change', async () => {
    // given
    const { sessionList, rerender } = setup();
    await screen.findByRole('button', { name: /^first/ });
    // when
    rerender(<SessionsPage kind="vibe" active={second} tabs={[second]} />);
    // then
    await waitFor(() => {
      expect(sessionList).toHaveBeenCalledTimes(2);
    });
  });

  test('hides closed Merge main vibes until Show Merge main is ticked', async () => {
    // given
    setup({ sessionList: vi.fn(() => Promise.resolve({ current: 'b-2', sessions: [...sessions, merge] })) });
    const nav = screen.getByRole('navigation', { name: 'Vibemode sessions' });
    await within(nav).findByRole('button', { name: /^first/ });
    expect(within(nav).queryByRole('button', { name: /^Merge main/ })).not.toBeInTheDocument();
    // when
    await userEvent.click(within(nav).getByRole('checkbox', { name: 'Show merge main vibes (1)' }));
    // then
    expect(within(nav).getByRole('button', { name: /^Merge main abc1234/ })).toBeVisible();
  });

  test.each([
    { kind: 'vibe' as const, label: 'Search vibes' },
    { kind: 'general' as const, label: 'Search sessions' },
  ])('$label keeps only the sessions whose name matches, in any case', async ({ kind, label }) => {
    // given
    setup({}, kind);
    await screen.findByRole('button', { name: /first/ });
    // when
    await userEvent.type(screen.getByRole('searchbox', { name: label }), 'THI');
    // then
    expect(screen.getByRole('button', { name: /^(Vibe: )?third/ })).toBeVisible();
    expect(screen.queryByRole('button', { name: /^(Vibe: )?(first|second)/ })).not.toBeInTheDocument();
  });

  test('a search finds closed Merge main vibes too', async () => {
    // given
    setup({ sessionList: vi.fn(() => Promise.resolve({ current: 'b-2', sessions: [...sessions, merge] })) });
    await screen.findByRole('button', { name: /^first/ });
    // when
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search vibes' }), 'merge');
    // then
    expect(screen.getByRole('button', { name: /^Merge main abc1234/ })).toBeVisible();
    expect(screen.queryByRole('checkbox', { name: /Show merge main vibes/ })).not.toBeInTheDocument();
  });

  test('says it is loading until the first list arrives', async () => {
    // given
    let resolve: (value: Awaited<ReturnType<MapleApi['tabs']['sessionList']>>) => void = () => undefined;
    const sessionList = vi.fn(
      () =>
        new Promise<Awaited<ReturnType<MapleApi['tabs']['sessionList']>>>((r) => {
          resolve = r;
        }),
    );
    // when
    setup({ sessionList });
    // then
    const nav = screen.getByRole('navigation', { name: 'Vibemode sessions' });
    expect(within(nav).getByText('Loading sessions…')).toBeVisible();
    // when
    act(() => {
      resolve({ current: 'b-2', sessions });
    });
    // then
    expect(await within(nav).findByRole('button', { name: /^first/ })).toBeVisible();
    expect(within(nav).queryByText('Loading sessions…')).not.toBeInTheDocument();
  });

  test('stops loading when the first list fails', async () => {
    // given
    setup({ sessionList: vi.fn(() => Promise.reject(new Error('listing sessions: timed out'))) });
    const nav = screen.getByRole('navigation', { name: 'Vibemode sessions' });
    // when
    await within(nav).findByText('listing sessions: timed out');
    // then
    expect(within(nav).queryByText('Loading sessions…')).not.toBeInTheDocument();
  });

  test('remembers Show merge main vibes the next time the page opens', async () => {
    // given
    const sessionList = vi.fn(() => Promise.resolve({ current: 'b-2', sessions: [...sessions, merge] }));
    setup({ sessionList });
    const nav = () => screen.getByRole('navigation', { name: 'Vibemode sessions' });
    await userEvent.click(await within(nav()).findByRole('checkbox', { name: 'Show merge main vibes (1)' }));
    cleanup();
    // when
    setup({ sessionList });
    // then
    expect(await within(nav()).findByRole('checkbox', { name: 'Show merge main vibes (1)' })).toBeChecked();
    expect(within(nav()).getByRole('button', { name: /^Merge main abc1234/ })).toBeVisible();
  });

  test('Show Merge main stays while ticked, and unticking hides the merges again', async () => {
    // given
    setup({ sessionList: vi.fn(() => Promise.resolve({ current: 'b-2', sessions: [...sessions, merge] })) });
    const nav = screen.getByRole('navigation', { name: 'Vibemode sessions' });
    await within(nav).findByRole('button', { name: /^first/ });
    const box = () => within(nav).getByRole('checkbox', { name: 'Show merge main vibes (1)' });
    // when
    await userEvent.click(box());
    const shown = box();
    const ticked = shown instanceof HTMLInputElement && shown.checked;
    await userEvent.click(box());
    // then
    expect(ticked).toBe(true);
    expect(box()).not.toBeChecked();
    expect(within(nav).queryByRole('button', { name: /^Merge main/ })).not.toBeInTheDocument();
  });

  test('an open Merge main vibe stays listed with no Show Merge main box', async () => {
    // given
    const running = { ...merge, tabId: 'tab-0', closedAt: null };
    const tab = listedTab('tab-0', 'b-0', 'Vibe: Merge main abc1234');
    const { rerender } = setup({
      sessionList: vi.fn(() => Promise.resolve({ current: 'b-2', sessions: [...sessions, running] })),
    });
    // when
    rerender(<SessionsPage kind="vibe" active={second} tabs={[second, third, tab]} />);
    // then
    const nav = screen.getByRole('navigation', { name: 'Vibemode sessions' });
    expect(await within(nav).findByRole('button', { name: /^Merge main abc1234/ })).toBeVisible();
    expect(within(nav).queryByRole('checkbox', { name: /Show merge main vibes/ })).not.toBeInTheDocument();
  });

  test('the general page shows its sessions without the Session: prefix', async () => {
    // given
    const ideas = listedTab('tab-5', 'g-5', 'Session: ideas', 'general');
    const listed = { sessionId: 'g-5', name: 'Session: ideas', startedAt: 1, tabId: 'tab-5', closedAt: null };
    const { rerender } = setup(
      { sessionList: vi.fn(() => Promise.resolve({ current: null, sessions: [listed] })) },
      'general',
    );
    // when
    rerender(<SessionsPage kind="general" active={ideas} tabs={[ideas]} />);
    // then
    expect(await screen.findByRole('button', { name: /^ideas/ })).toBeVisible();
    expect(screen.getByRole('button', { name: 'Close ideas' })).toBeVisible();
  });

  test('a search ignores spaces around the text', async () => {
    // given
    setup();
    await screen.findByRole('button', { name: /^first/ });
    // when
    await userEvent.type(screen.getByRole('searchbox', { name: 'Search vibes' }), '  thi ');
    // then
    expect(screen.getByRole('button', { name: /^third/ })).toBeVisible();
    expect(screen.queryByRole('button', { name: /^(first|second)/ })).not.toBeInTheDocument();
  });

  test.each([
    ['vibe' as const, 'New vibe'],
    ['general' as const, 'New session'],
  ])('%s: %s is the main action and Close is a ghost button', async (kind, start) => {
    // given
    setup({}, kind);
    // when
    const closes = await screen.findAllByRole('button', { name: /^Close / });
    // then
    expect(screen.getByRole('button', { name: start })).toHaveAttribute('data-variant', 'primary');
    expect(closes.length).toBeGreaterThan(0);
    expect(closes.filter((b) => b.getAttribute('data-variant') !== 'ghost')).toEqual([]);
  });

  test.each<{ name: string; seen: Record<string, Dot>; item: string; want: Record<string, Dot> }>([
    {
      name: 'a read waiting vibe offers Mark as unread',
      seen: { 'tab-3': 'waiting' as const },
      item: 'Mark as unread',
      want: {},
    },
    {
      name: 'an unread waiting vibe offers Mark as read',
      seen: {},
      item: 'Mark as read',
      want: { 'tab-3': 'waiting' },
    },
  ])('right-click on $name', async ({ seen, item, want }) => {
    // given
    setup();
    useMaple.setState({ statuses: { 'tab-3': status('tab-3', 'waiting') }, seen });
    const row = await screen.findByRole('button', { name: 'third' });
    // when
    await userEvent.pointer({ keys: '[MouseRight]', target: row });
    await userEvent.click(screen.getByRole('menuitem', { name: item }));
    // then
    expect(useMaple.getState().seen).toEqual(want);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  test('right-click on an idle vibe marks it unread', async () => {
    // given
    const markUnread = vi.fn();
    setup({ markUnread });
    useMaple.setState({ statuses: { 'tab-3': status('tab-3', 'idle') } });
    const row = await screen.findByRole('button', { name: 'third' });
    // when
    await userEvent.pointer({ keys: '[MouseRight]', target: row });
    await userEvent.click(screen.getByRole('menuitem', { name: 'Mark as unread' }));
    // then
    expect(markUnread).toHaveBeenCalledWith('tab-3', false);
  });

  test('right-click works again after the menu is used', async () => {
    // given
    setup();
    useMaple.setState({ statuses: { 'tab-3': status('tab-3', 'idle') } });
    const row = await screen.findByRole('button', { name: 'third' });
    await userEvent.pointer({ keys: '[MouseRight]', target: row });
    await userEvent.click(screen.getByRole('menuitem', { name: 'Mark as unread' }));
    // when
    await userEvent.pointer({ keys: '[MouseRight]', target: row });
    // then
    expect(screen.getByRole('menu')).toBeVisible();
  });

  test('Mark as read turns the vibe idle', async () => {
    // given
    const markRead = vi.fn();
    setup({ markRead });
    useMaple.setState({ statuses: { 'tab-3': status('tab-3', 'waiting') }, seen: {} });
    const row = await screen.findByRole('button', { name: 'third' });
    // when
    await userEvent.pointer({ keys: '[MouseRight]', target: row });
    await userEvent.click(screen.getByRole('menuitem', { name: 'Mark as read' }));
    // then
    expect(markRead).toHaveBeenCalledWith('tab-3');
  });

  test('right-click on a working vibe opens no menu', async () => {
    // given
    setup();
    useMaple.setState({ statuses: { 'tab-3': status('tab-3', 'working') } });
    const row = await screen.findByRole('button', { name: 'third' });
    // when
    await userEvent.pointer({ keys: '[MouseRight]', target: row });
    // then
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
