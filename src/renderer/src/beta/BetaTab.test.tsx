import type { MapleApi } from '@shared/api/mapleApi';
import type { TabState } from '@shared/types/tabs/tabState';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import { BetaTab } from './BetaTab';

vi.mock('@renderer/claude/ClaudePane', () => ({
  ClaudePane: ({ tabId }: { tabId: string }) => <div data-testid="claude-pane">{tabId}</div>,
}));

const betaTab: TabState = {
  id: 'beta-tab',
  projectKey: 'BEAR',
  kind: 'beta',
  cardKey: null,
  sessionId: 'b-2',
  name: 'Beta: second',
  worktreePath: null,
  worktreePaths: [],
};

const sessions = [
  { sessionId: 'b-2', name: 'Beta: second', startedAt: Date.UTC(2026, 11, 18, 12) },
  { sessionId: 'b-1', name: 'Beta: first', startedAt: Date.UTC(2026, 11, 17, 12) },
];

function setup(tabs: Partial<MapleApi['tabs']> = {}) {
  const betaSessions = vi.fn(() => Promise.resolve({ current: 'b-2', sessions }));
  const startBeta = vi.fn((projectKey: string) => Promise.resolve({ ...betaTab, projectKey }));
  const resumeBeta = vi.fn((projectKey: string) => Promise.resolve({ ...betaTab, projectKey }));
  fakeMaple({ tabs: { betaSessions, startBeta, resumeBeta, ...tabs } });
  const { rerender } = render(<BetaTab tab={betaTab} />);
  return { betaSessions, startBeta, resumeBeta, rerender };
}

describe('BetaTab', () => {
  test('lists the Beta sessions with the current one marked', async () => {
    // given
    setup();
    // when
    const nav = screen.getByRole('navigation', { name: 'Vibemode sessions' });
    // then
    const current = await within(nav).findByRole('button', { name: /Beta: second/ });
    expect(current).toHaveAttribute('aria-current', 'true');
    expect(within(nav).getByRole('button', { name: /Beta: first/ })).not.toHaveAttribute('aria-current');
    expect(current).toHaveAccessibleDescription(new Date(sessions[0].startedAt).toLocaleDateString());
    expect(
      within(nav).getByText('Changes land on the beta branch right away. Nothing here is reviewed.'),
    ).toBeVisible();
  });

  test('New session opens the name form and Start starts the session', async () => {
    // given
    const { startBeta, betaSessions, rerender } = setup();
    await screen.findByRole('button', { name: /Beta: first/ });
    // when
    await userEvent.click(screen.getByRole('button', { name: 'New session' }));
    await userEvent.type(screen.getByRole('textbox', { name: 'Session name' }), 'third{Enter}');
    // then
    expect(startBeta).toHaveBeenCalledWith('BEAR', 'third');
    await waitFor(() => {
      expect(screen.queryByRole('textbox', { name: 'Session name' })).not.toBeInTheDocument();
    });
    rerender(<BetaTab tab={{ ...betaTab, sessionId: 's-beta', name: 'Beta: third' }} />);
    await waitFor(() => {
      expect(betaSessions).toHaveBeenCalledTimes(2);
    });
  });

  test('picking another session resumes it', async () => {
    // given
    const { resumeBeta } = setup();
    // when
    await userEvent.click(await screen.findByRole('button', { name: /Beta: first/ }));
    // then
    expect(resumeBeta).toHaveBeenCalledWith('BEAR', 'b-1');
  });

  test('a failed resume shows the error', async () => {
    // given
    setup({ resumeBeta: vi.fn(() => Promise.reject(new Error('resuming beta session: no VM'))) });
    // when
    await userEvent.click(await screen.findByRole('button', { name: /Beta: first/ }));
    // then
    expect(await screen.findByText('resuming beta session: no VM')).toBeVisible();
    const nav = screen.getByRole('navigation', { name: 'Vibemode sessions' });
    expect(within(nav).getByRole('button', { name: 'Beta: first' })).toBeEnabled();
    expect(within(nav).getByRole('button', { name: 'Beta: second' })).toBeEnabled();
  });

  test('the session rows are disabled while a new session starts', async () => {
    // given
    setup({ startBeta: vi.fn(() => new Promise<never>(() => undefined)) });
    await screen.findByRole('button', { name: 'Beta: first' });
    await userEvent.click(screen.getByRole('button', { name: 'New session' }));
    // when
    await userEvent.type(screen.getByRole('textbox', { name: 'Session name' }), 'third{Enter}');
    // then
    const nav = screen.getByRole('navigation', { name: 'Vibemode sessions' });
    expect(within(nav).getByRole('button', { name: 'Beta: first' })).toBeDisabled();
    expect(within(nav).getByRole('button', { name: 'Beta: second' })).toBeDisabled();
  });

  test('the session rows are disabled and the picked one says Opening… while a resume runs', async () => {
    // given
    setup({ resumeBeta: vi.fn(() => new Promise<never>(() => undefined)) });
    // when
    await userEvent.click(await screen.findByRole('button', { name: /Beta: first/ }));
    // then
    const nav = screen.getByRole('navigation', { name: 'Vibemode sessions' });
    expect(within(nav).getByRole('button', { name: /Opening…/ })).toBeDisabled();
    expect(within(nav).getByRole('button', { name: /Beta: second/ })).toBeDisabled();
  });

  test('a failed start shows the error', async () => {
    // given
    setup({ startBeta: vi.fn(() => Promise.reject(new Error('starting beta session: no VM'))) });
    await userEvent.click(screen.getByRole('button', { name: 'New session' }));
    // when
    await userEvent.type(screen.getByRole('textbox', { name: 'Session name' }), 'third{Enter}');
    // then
    expect(await screen.findByText('starting beta session: no VM')).toBeVisible();
  });

  test('shows the Claude pane of the beta tab', () => {
    // given
    setup();
    // when
    const pane = screen.getByTestId('claude-pane');
    // then
    expect(pane).toHaveTextContent('beta-tab');
  });
});
