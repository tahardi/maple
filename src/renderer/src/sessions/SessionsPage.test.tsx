import type { MapleApi } from '@shared/api/mapleApi';
import type { ListKind } from '@shared/types/sessionList/listKind';
import type { ListedSession } from '@shared/types/sessionList/listedSession';
import type { TabState } from '@shared/types/tabs/tabState';
import type { TabStatus } from '@shared/types/tabs/tabStatus';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { PaneAction } from '@renderer/claude/ClaudePane';
import { useMaple } from '@renderer/store';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import { SessionsPage } from './SessionsPage';

vi.mock('@renderer/claude/ClaudePane', () => ({
  ClaudePane: ({ tabId, actions }: { tabId: string; actions: readonly PaneAction[] }) => (
    <div data-testid="claude-pane">
      {tabId}
      {actions.map((a) => (
        <button key={a.label} type="button" onClick={a.onClick}>
          {a.label}
        </button>
      ))}
    </div>
  ),
}));

function listedTab(id: string, sessionId: string, name: string, kind: ListKind = 'beta'): TabState {
  return { id, projectKey: 'BEAR', kind, cardKey: null, sessionId, name, worktreePath: null, worktreePaths: [] };
}

const second = listedTab('tab-2', 'b-2', 'Vibe: second');
const third = listedTab('tab-3', 'b-3', 'Vibe: third');

const sessions: ListedSession[] = [
  { sessionId: 'b-3', name: 'Vibe: third', startedAt: Date.UTC(2026, 11, 19, 12), tabId: 'tab-3', closedAt: null },
  { sessionId: 'b-2', name: 'Vibe: second', startedAt: Date.UTC(2026, 11, 18, 12), tabId: 'tab-2', closedAt: null },
  { sessionId: 'b-1', name: 'Vibe: first', startedAt: Date.UTC(2026, 11, 17, 12), tabId: null, closedAt: 5 },
];

function setup(tabs: Partial<MapleApi['tabs']> = {}, kind: ListKind = 'beta') {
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
  test('lists open sessions first, then closed ones, with the shown one marked', async () => {
    // given
    setup();
    // when
    const nav = screen.getByRole('navigation', { name: 'Vibemode sessions' });
    // then
    const current = await within(nav).findByRole('button', { name: /^Vibe: second/ });
    expect(current).toHaveAttribute('aria-current', 'true');
    expect(current).toHaveAccessibleDescription('12/18/2026');
    const names = within(nav)
      .getAllByRole('button', { name: /^Vibe:/ })
      .map((b) => b.firstChild?.textContent);
    expect(names).toEqual(['Vibe: third', 'Vibe: second', 'Vibe: first']);
    expect(within(nav).getByRole('button', { name: 'New vibe' })).toBeVisible();
    expect(within(nav).getByRole('heading', { name: 'Running Vibes' })).toBeVisible();
    expect(within(nav).getByRole('heading', { name: 'Closed Vibes' })).toBeVisible();
    const warning = within(nav).getByText('Changes land on the beta branch right away. Nothing here is reviewed.');
    expect(warning).toBeVisible();
    expect(warning.compareDocumentPosition(current) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  test('an open session shows its status as a dot before its name', async () => {
    // given
    setup();
    const status: TabStatus = {
      tabId: 'tab-3',
      dot: 'working',
      sessionAlive: true,
      exitCode: null,
      resumeFailed: false,
      sync: null,
    };
    useMaple.setState({ statuses: { 'tab-3': status } });
    // when
    const row = (await screen.findByRole('button', { name: /^Vibe: third/ })).parentElement;
    // then
    expect(row).not.toBeNull();
    expect(within(row as HTMLElement).getByRole('img', { name: 'Working' })).toBeVisible();
    expect(screen.getByRole('button', { name: /^Vibe: third/ })).toHaveAccessibleDescription('12/19/2026');
  });

  test('Promote at the foot of the list runs /promote in the vibe being viewed', async () => {
    // given
    const sendPrompt = vi.fn();
    setup();
    window.maple.session.sendPrompt = sendPrompt;
    const nav = screen.getByRole('navigation', { name: 'Vibemode sessions' });
    // when
    await userEvent.click(within(nav).getByRole('button', { name: 'Promote' }));
    // then
    expect(sendPrompt).toHaveBeenCalledWith('tab-2', '/promote');
    expect(
      within(nav).getByText('Groups beta work not yet on main by feature and files cards for the ones you pick.'),
    ).toBeVisible();
    expect(screen.getAllByTestId('claude-pane').every((p) => within(p).queryByRole('button') === null)).toBe(true);
  });

  test('Promote is disabled with a reason when no vibe is shown', () => {
    // given
    const { rerender } = setup();
    // when
    rerender(<SessionsPage kind="beta" active={null} tabs={[second, third]} />);
    // then
    expect(screen.getByRole('button', { name: 'Promote' })).toBeDisabled();
    expect(screen.getByText('Open a vibe to promote from it.')).toBeVisible();
  });

  test('the general page has no Promote button', () => {
    // given
    setup({}, 'general');
    // when
    const promote = screen.queryByRole('button', { name: 'Promote' });
    // then
    expect(promote).not.toBeInTheDocument();
  });

  test('picking an open session shows it without resuming anything', async () => {
    // given
    const { activate, resumeListed } = setup();
    // when
    await userEvent.click(await screen.findByRole('button', { name: /^Vibe: third/ }));
    // then
    expect(activate).toHaveBeenCalledWith('tab-3');
    expect(resumeListed).not.toHaveBeenCalled();
  });

  test('picking a closed session resumes it and shows its tab', async () => {
    // given
    const { activate, resumeListed } = setup();
    // when
    await userEvent.click(await screen.findByRole('button', { name: /^Vibe: first/ }));
    // then
    expect(resumeListed).toHaveBeenCalledWith('beta', 'BEAR', 'b-1');
    await waitFor(() => {
      expect(activate).toHaveBeenCalledWith('tab-1');
    });
  });

  test('Close closes only that session', async () => {
    // given
    const { closeTab } = setup();
    // when
    await userEvent.click(await screen.findByRole('button', { name: 'Close Vibe: third' }));
    // then
    expect(closeTab).toHaveBeenCalledWith('tab-3', false);
    expect(screen.queryByRole('button', { name: 'Close Vibe: first' })).not.toBeInTheDocument();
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
    // when
    await userEvent.click(await screen.findByRole('button', { name: 'Close Vibe: third' }));
    const closing = screen.getByRole('button', { name: 'Close Vibe: third' });
    fail(new Error('closing tab: tmux is gone'));
    // then
    expect(closing).toHaveTextContent('Closing…');
    expect(closing).toBeDisabled();
    expect(await screen.findByText('closing tab: tmux is gone')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Close Vibe: third' })).toBeEnabled();
  });

  test('keeps a pane for every open session and shows only the active one', () => {
    // given
    setup();
    // when
    const panes = screen.getAllByTestId('claude-pane');
    // then
    expect(panes.map((p) => p.firstChild?.textContent)).toEqual(['tab-2', 'tab-3']);
    expect(panes.filter((p) => p.closest('[hidden]') === null).map((p) => p.firstChild?.textContent)).toEqual([
      'tab-2',
    ]);
  });

  test('with no active session asks to pick or start one', () => {
    // given
    const { rerender } = setup();
    // when
    rerender(<SessionsPage kind="beta" active={null} tabs={[second, third]} />);
    // then
    expect(screen.getByText('Pick a vibe or start a new one.')).toBeVisible();
    expect(screen.getAllByTestId('claude-pane').every((p) => p.closest('[hidden]') !== null)).toBe(true);
  });

  test('New session starts a session in this list and shows it', async () => {
    // given
    const { startListed, activate } = setup({}, 'general');
    await screen.findByRole('button', { name: /^Vibe: first/ });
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

  test('the general page names sessions Session:, heads Running and Closed Sessions, and says what they are', async () => {
    // given
    setup({}, 'general');
    // when
    const nav = screen.getByRole('navigation', { name: 'General sessions' });
    await userEvent.click(within(nav).getByRole('button', { name: 'New session' }));
    // then
    expect(await within(nav).findByRole('heading', { name: 'Closed Sessions' })).toBeVisible();
    expect(within(nav).getByRole('heading', { name: 'Running Sessions' })).toBeVisible();
    expect(within(nav).getByText('Session:')).toBeVisible();
    expect(within(nav).queryByText(/beta branch/)).not.toBeInTheDocument();
    expect(within(nav).getByText('Claude sessions in your home folder, not tied to a card or repo.')).toBeVisible();
  });

  test('a failed resume shows the error and leaves the rows enabled', async () => {
    // given
    setup({ resumeListed: vi.fn(() => Promise.reject(new Error('resuming Beta session: no VM'))) });
    // when
    await userEvent.click(await screen.findByRole('button', { name: /^Vibe: first/ }));
    // then
    expect(await screen.findByText('resuming Beta session: no VM')).toBeVisible();
    expect(screen.getByRole('button', { name: /^Vibe: first/ })).toBeEnabled();
  });

  test('the rows are disabled and the picked one says Opening… while a resume runs', async () => {
    // given
    setup({ resumeListed: vi.fn(() => new Promise<never>(() => undefined)) });
    // when
    await userEvent.click(await screen.findByRole('button', { name: /^Vibe: first/ }));
    // then
    const nav = screen.getByRole('navigation', { name: 'Vibemode sessions' });
    expect(within(nav).getByRole('button', { name: /Opening…/ })).toBeDisabled();
    expect(within(nav).getByRole('button', { name: /^Vibe: second/ })).toBeDisabled();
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
    await screen.findByRole('button', { name: /^Vibe: first/ });
    // when
    rerender(<SessionsPage kind="beta" active={second} tabs={[second]} />);
    // then
    await waitFor(() => {
      expect(sessionList).toHaveBeenCalledTimes(2);
    });
  });
});
