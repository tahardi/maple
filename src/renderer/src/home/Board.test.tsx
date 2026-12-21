import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { card, SPRINT } from '../testing/sprintFixture';
import { useMaple } from '../store';
import { fakeMaple } from '../testing/fakeMaple';
import { Board } from './Board';

const START = {
  me: null,
  openKeys: new Set<string>(),
  starting: new Set<string>(),
  onStart: vi.fn(),
  queued: [],
  status: null,
  filter: null,
};

describe('Board', () => {
  beforeEach(() => {
    localStorage.clear();
    useMaple.setState(useMaple.getInitialState(), true);
    fakeMaple();
  });

  test.each([
    { column: 'To Do', keys: ['DIG-41'] },
    { column: 'In Progress', keys: ['DIG-44'] },
    { column: 'In Review', keys: ['DIG-45'] },
  ])('puts $keys in the $column column', ({ column, keys }) => {
    // given
    render(
      <Board projectKey="DIG" sprint={SPRINT} selected={new Set()} onSelect={vi.fn()} onToggle={vi.fn()} {...START} />,
    );
    // when
    const tiles = within(screen.getByRole('region', { name: column }))
      .getAllByRole('button')
      .filter((b) => b.dataset.key !== undefined);
    // then
    expect(tiles.map((t) => t.dataset.key)).toEqual(keys);
  });

  test.each([
    {
      name: 'In Progress puts cards whose session needs you first',
      column: 'In Progress' as const,
      want: ['DIG-62', 'DIG-60', 'DIG-61'],
    },
    { name: 'In Review keeps sprint order', column: 'In Review' as const, want: ['DIG-60', 'DIG-61', 'DIG-62'] },
  ])('$name', ({ column, want }) => {
    // given
    const sprint = {
      ...SPRINT,
      cards: [card('DIG-60', column), card('DIG-61', column), card('DIG-62', column)],
    };
    const tab = (id: string, cardKey: string) => ({
      id,
      projectKey: 'DIG',
      kind: 'card' as const,
      cardKey,
      sessionId: `s-${id}`,
      worktreePath: null,
      worktreePaths: [],
    });
    const status = (tabId: string, dot: 'waiting' | 'working') => ({
      tabId,
      dot,
      sessionAlive: true,
      exitCode: null,
      resumeFailed: false,
      sync: null,
    });
    useMaple.setState({
      tabs: [tab('t1', 'DIG-60'), tab('t2', 'DIG-62')],
      statuses: { t1: status('t1', 'working'), t2: status('t2', 'waiting') },
    });
    // when
    render(
      <Board projectKey="DIG" sprint={sprint} selected={new Set()} onSelect={vi.fn()} onToggle={vi.fn()} {...START} />,
    );
    // then
    const tiles = within(screen.getByRole('region', { name: column })).getAllByRole('button');
    expect(tiles.map((t) => t.dataset.key)).toEqual(want);
  });

  test('every column header shows its card count', () => {
    // given
    // when
    render(
      <Board projectKey="DIG" sprint={SPRINT} selected={new Set()} onSelect={vi.fn()} onToggle={vi.fn()} {...START} />,
    );
    // then
    const headings = ['To Do', 'In Progress', 'In Review', 'Done'].map(
      (column) => within(screen.getByRole('region', { name: column })).getByRole('heading').textContent,
    );
    expect(headings).toEqual(['To Do 1', 'In Progress 1', 'In Review 1', 'Done 2']);
  });

  test('Done starts collapsed with its count and expands on click', async () => {
    // given
    render(
      <Board projectKey="DIG" sprint={SPRINT} selected={new Set()} onSelect={vi.fn()} onToggle={vi.fn()} {...START} />,
    );
    const done = screen.getByRole('region', { name: 'Done' });
    const expand = within(done).getByRole('button');
    expect(expand).toHaveAccessibleName('Expand Done column');
    expect(expand).toHaveAttribute('aria-expanded', 'false');
    expect(expand).toHaveTextContent(/^Done 2$/);
    // when
    await userEvent.click(expand);
    // then
    const buttons = within(done).getAllByRole('button');
    expect(buttons.filter((b) => b.dataset.key !== undefined).map((b) => b.dataset.key)).toEqual(['DIG-40', 'DIG-39']);
    expect(within(done).getByRole('button', { name: 'Collapse Done column' })).toHaveAttribute('aria-expanded', 'true');
  });

  test('Done stays open for the project after a remount', async () => {
    // given
    const { unmount } = render(
      <Board projectKey="DIG" sprint={SPRINT} selected={new Set()} onSelect={vi.fn()} onToggle={vi.fn()} {...START} />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Expand Done column' }));
    unmount();
    // when
    render(
      <Board projectKey="DIG" sprint={SPRINT} selected={new Set()} onSelect={vi.fn()} onToggle={vi.fn()} {...START} />,
    );
    // then
    expect(screen.getByRole('button', { name: /^DIG-40/ })).toBeInTheDocument();
  });

  test('another project keeps its Done collapsed', () => {
    // given
    localStorage.setItem('maple.doneOpen.DIG', 'true');
    // when
    render(
      <Board projectKey="BEAR" sprint={SPRINT} selected={new Set()} onSelect={vi.fn()} onToggle={vi.fn()} {...START} />,
    );
    // then
    expect(screen.queryByRole('button', { name: /^DIG-40/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Expand Done column' })).toBeInTheDocument();
  });

  test('Collapse hides the Done tiles again', async () => {
    // given
    localStorage.setItem('maple.doneOpen.DIG', 'true');
    render(
      <Board projectKey="DIG" sprint={SPRINT} selected={new Set()} onSelect={vi.fn()} onToggle={vi.fn()} {...START} />,
    );
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Collapse Done column' }));
    // then
    expect(screen.queryByRole('button', { name: /^DIG-40/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Expand Done column' })).toHaveAttribute('aria-expanded', 'false');
  });

  test('only To Do tiles have checkboxes', async () => {
    // given
    const onToggle = vi.fn();
    render(
      <Board projectKey="DIG" sprint={SPRINT} selected={new Set()} onSelect={vi.fn()} onToggle={onToggle} {...START} />,
    );
    // when
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select DIG-41' }));
    // then
    expect(screen.getAllByRole('checkbox').map((c) => c.getAttribute('aria-label'))).toEqual(['Select DIG-41']);
    expect(onToggle).toHaveBeenCalledWith('DIG-41');
  });

  test('marks a card blocked by an unfinished card with an icon', () => {
    // given
    render(
      <Board projectKey="DIG" sprint={SPRINT} selected={new Set()} onSelect={vi.fn()} onToggle={vi.fn()} {...START} />,
    );
    // when
    const blocked = screen.getByRole('button', { name: /^DIG-41/ });
    const doneBlocker = screen.getByRole('button', { name: /^DIG-45/ });
    // then
    expect(blocked).toHaveAttribute('data-blocked', 'true');
    expect(blocked).toHaveTextContent('⛔ Blocked by DIG-44');
    expect(doneBlocker).not.toHaveAttribute('data-blocked');
  });

  test('lists every unfinished blocker', () => {
    // given
    const sprint = {
      ...SPRINT,
      cards: [
        card('DIG-50', 'To Do', {
          blockedBy: [
            { key: 'DIG-44', status: 'In Progress' as const },
            { key: 'DIG-40', status: 'Done' as const },
            { key: 'DIG-41', status: 'To Do' as const },
          ],
        }),
      ],
    };
    // when
    render(
      <Board projectKey="DIG" sprint={sprint} selected={new Set()} onSelect={vi.fn()} onToggle={vi.fn()} {...START} />,
    );
    // then
    expect(screen.getByRole('button', { name: /^DIG-50/ })).toHaveTextContent('⛔ Blocked by DIG-44, DIG-41');
  });

  test('shows the sprint name, dates, and done count', () => {
    // given
    render(
      <Board projectKey="DIG" sprint={SPRINT} selected={new Set()} onSelect={vi.fn()} onToggle={vi.fn()} {...START} />,
    );
    // when
    const header = screen.getByRole('banner');
    // then
    expect(header).toHaveTextContent('DIG Sprint 3');
    expect(header).toHaveTextContent('Oct 12 – Oct 25');
    expect(header).toHaveTextContent('2 of 5 done');
  });

  test('tiles show key, summary, points, and labels', () => {
    // given
    render(
      <Board projectKey="DIG" sprint={SPRINT} selected={new Set()} onSelect={vi.fn()} onToggle={vi.fn()} {...START} />,
    );
    // when
    const tile = screen.getByRole('button', { name: /^DIG-44/ });
    // then
    expect(tile).toHaveTextContent('DIG-44');
    expect(tile).toHaveTextContent('Summary of DIG-44');
    expect(tile).toHaveTextContent('3 pts');
    expect(tile).toHaveTextContent('parallelizable');
  });

  test('hides points and labels a card does not have', () => {
    // given
    localStorage.setItem('maple.doneOpen.DIG', 'true');
    render(
      <Board projectKey="DIG" sprint={SPRINT} selected={new Set()} onSelect={vi.fn()} onToggle={vi.fn()} {...START} />,
    );
    // when
    const tile = screen.getByRole('button', { name: /^DIG-39/ });
    // then
    expect(tile).toHaveTextContent(/^DIG-39Summary of DIG-39Unassigned$/);
  });

  test('marks selected cards and selects a card on click', async () => {
    // given
    const onSelect = vi.fn();
    render(
      <Board
        projectKey="DIG"
        sprint={SPRINT}
        selected={new Set(['DIG-41'])}
        onSelect={onSelect}
        onToggle={vi.fn()}
        {...START}
      />,
    );
    // when
    await userEvent.click(screen.getByRole('button', { name: /^DIG-44/ }));
    // then
    expect(screen.getByRole('button', { name: /^DIG-41/ })).toHaveAttribute('data-highlighted', 'true');
    expect(screen.getByRole('button', { name: /^DIG-44/ })).not.toHaveAttribute('data-highlighted');
    expect(onSelect).toHaveBeenCalledWith('DIG-44');
  });

  test('only To Do tiles without an open tab offer Start', () => {
    // given
    const sprint = {
      ...SPRINT,
      cards: [
        card('DIG-41', 'To Do'),
        card('DIG-42', 'To Do'),
        card('DIG-43', 'To Do', { blockedBy: [{ key: 'DIG-44', status: 'In Progress' as const }] }),
        card('DIG-44', 'In Progress'),
      ],
    };
    // when
    render(
      <Board
        projectKey="DIG"
        sprint={sprint}
        selected={new Set()}
        onSelect={vi.fn()}
        onToggle={vi.fn()}
        openKeys={new Set(['DIG-42'])}
        starting={new Set()}
        onStart={vi.fn()}
        me={null}
        queued={[]}
        status={null}
        filter={null}
      />,
    );
    // then
    const starts = screen.getAllByRole('button', { name: /^Start / });
    expect(starts.map((b) => b.getAttribute('aria-label'))).toEqual(['Start DIG-41', 'Start DIG-43']);
  });

  test('a To Do tile assigned to someone else offers no Start and no checkbox', () => {
    // given
    const sprint = {
      ...SPRINT,
      cards: [
        card('DIG-41', 'To Do', { assignee: { accountId: 'p1', name: 'Pat Lee' } }),
        card('DIG-42', 'To Do', { assignee: { accountId: 'm1', name: 'Taylor' } }),
        card('DIG-43', 'To Do'),
      ],
    };
    // when
    render(
      <Board
        projectKey="DIG"
        sprint={sprint}
        selected={new Set()}
        onSelect={vi.fn()}
        onToggle={vi.fn()}
        {...START}
        me="m1"
      />,
    );
    // then
    const labels = (role: string, name: RegExp) =>
      screen.getAllByRole(role, { name }).map((el) => el.getAttribute('aria-label'));
    expect(labels('button', /^Start /)).toEqual(['Start DIG-42', 'Start DIG-43']);
    expect(labels('checkbox', /^Select /)).toEqual(['Select DIG-42', 'Select DIG-43']);
    expect(screen.getByRole('button', { name: /^DIG-41/ })).toBeInTheDocument();
  });

  test('a starting tile reads Starting… and is disabled', () => {
    // given
    const sprint = { ...SPRINT, cards: [card('DIG-41', 'To Do'), card('DIG-42', 'To Do')] };
    // when
    render(
      <Board
        projectKey="DIG"
        sprint={sprint}
        selected={new Set()}
        onSelect={vi.fn()}
        onToggle={vi.fn()}
        openKeys={new Set()}
        starting={new Set(['DIG-41'])}
        onStart={vi.fn()}
        me={null}
        queued={[]}
        status={null}
        filter={null}
      />,
    );
    // then
    expect(screen.getByRole('button', { name: 'Start DIG-41' })).toHaveTextContent(/^Starting…$/);
    expect(screen.getByRole('button', { name: 'Start DIG-41' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Start DIG-42' })).toBeEnabled();
  });

  test('a queued To Do tile shows its place and cannot be ticked', () => {
    // given
    const sprint = { ...SPRINT, cards: [...SPRINT.cards, card('DIG-42', 'To Do')] };
    // when
    render(
      <Board
        projectKey="DIG"
        sprint={sprint}
        selected={new Set()}
        onSelect={vi.fn()}
        onToggle={vi.fn()}
        {...START}
        queued={['DIG-41']}
      />,
    );
    // then
    const tile = screen.getByRole('button', { name: /^DIG-41/ }).parentElement ?? document.body;
    expect(within(tile).getByText('Queued #1')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox', { name: 'Select DIG-41' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start DIG-41' })).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Select DIG-42' })).toBeInTheDocument();
  });

  test('the header shows the status at its end', () => {
    // given
    // when
    render(
      <Board
        projectKey="DIG"
        sprint={SPRINT}
        selected={new Set()}
        onSelect={vi.fn()}
        onToggle={vi.fn()}
        {...START}
        status={<span>2 queued</span>}
      />,
    );
    // then
    const header = screen.getByRole('banner');
    expect(within(header).getByText('2 queued')).toBeInTheDocument();
    expect(header.lastElementChild).toHaveTextContent('2 queued');
  });

  test('shows the assignee filter in the header', () => {
    // given
    // when
    render(
      <Board
        projectKey="DIG"
        sprint={SPRINT}
        selected={new Set()}
        onSelect={vi.fn()}
        onToggle={vi.fn()}
        {...START}
        filter={<select aria-label="Filter by assignee" />}
      />,
    );
    // then
    expect(
      within(screen.getByRole('banner')).getByRole('combobox', { name: 'Filter by assignee' }),
    ).toBeInTheDocument();
  });
});
