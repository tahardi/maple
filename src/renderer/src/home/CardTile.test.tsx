import type { PrInfo } from '@shared/types/github/prInfo';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeMaple } from '../testing/fakeMaple';
import { card } from '../testing/sprintFixture';
import { CardTile } from './CardTile';
import styles from './CardTile.module.css';
import css from './CardTile.module.css?raw';
import { useMaple } from '../store';

describe('CardTile', () => {
  beforeEach(() => {
    useMaple.setState(useMaple.getInitialState(), true);
  });

  test.each([
    ['open tab', 'DIG-44', 'tab-1', 'Needs you'],
    ['other card', 'DIG-45', 'tab-1', null],
    ['open tab and no status yet', 'DIG-44', 'tab-2', null],
  ])('shows the session dot for a card with an %s', (_name, cardKey, statusTab, label) => {
    // given
    useMaple.setState({
      tabs: [
        {
          id: 'tab-1',
          projectKey: 'DIG',
          kind: 'card',
          cardKey,
          sessionId: 's1',
          worktreePath: null,
          worktreePaths: [],
        },
      ],
      statuses: {
        [statusTab]: {
          tabId: statusTab,
          dot: 'waiting',
          sessionAlive: true,
          exitCode: null,
          resumeFailed: false,
          sync: null,
        },
      },
    });
    // when
    render(
      <CardTile
        card={card('DIG-44', 'In Progress')}
        selected={false}
        onSelect={vi.fn()}
        onToggle={null}
        onStart={null}
        starting={false}
        queued={[]}
      />,
    );
    // then
    if (label === null) {
      expect(screen.queryByRole('img')).not.toBeInTheDocument();
    } else {
      expect(screen.getByRole('img', { name: label })).toBeInTheDocument();
    }
  });

  test.each([
    { status: 'In Review' as const, badge: 'Checks failing' },
    { status: 'In Progress' as const, badge: null },
  ])('a $status card with a tab shows PR badge $badge', async ({ status, badge }) => {
    // given
    const failing: PrInfo = {
      number: 1,
      url: 'https://github.com/o/r/pull/1',
      title: 'PR',
      state: 'OPEN',
      deviations: null,
      needsTaylor: null,
      cardImpacts: null,
      body: '',
      headSha: 'abc',
      mergeable: 'MERGEABLE',
      checks: { passed: 0, failed: 1, pending: 0, total: 1, runs: [] },
    };
    const get = vi.fn(() => Promise.resolve({ data: failing, error: null, fetchedAt: null }));
    fakeMaple({ pr: { get } });
    useMaple.setState({
      tabs: [
        {
          id: 'tab-1',
          projectKey: 'DIG',
          kind: 'card',
          cardKey: 'DIG-45',
          sessionId: 's1',
          worktreePath: null,
          worktreePaths: [],
        },
      ],
    });
    // when
    render(
      <CardTile
        card={card('DIG-45', status)}
        selected={false}
        onSelect={vi.fn()}
        onToggle={null}
        onStart={null}
        starting={false}
        queued={[]}
      />,
    );
    // then
    if (badge === null) {
      expect(get).not.toHaveBeenCalled();
    } else {
      expect(await screen.findByText(badge)).toHaveAttribute('data-tone', 'danger');
      expect(get).toHaveBeenCalledWith('tab-1');
    }
  });

  test('shows labels as neutral badges', () => {
    // given
    // when
    render(
      <CardTile
        card={card('DIG-44', 'To Do')}
        selected={false}
        onSelect={vi.fn()}
        onToggle={null}
        onStart={null}
        starting={false}
        queued={[]}
      />,
    );
    // then
    expect(screen.getByText('parallelizable')).toHaveAttribute('data-tone', 'neutral');
  });

  test('shows no checkbox without onToggle', () => {
    // given
    render(
      <CardTile
        card={card('DIG-44', 'To Do')}
        selected={false}
        onSelect={vi.fn()}
        onToggle={null}
        onStart={null}
        starting={false}
        queued={[]}
      />,
    );
    // when
    const checkbox = screen.queryByRole('checkbox');
    // then
    expect(checkbox).not.toBeInTheDocument();
  });

  test('clicking the checkbox toggles the card without selecting it', async () => {
    // given
    const onSelect = vi.fn();
    const onToggle = vi.fn();
    render(
      <CardTile
        card={card('DIG-44', 'To Do')}
        selected={false}
        onSelect={onSelect}
        onToggle={onToggle}
        onStart={null}
        starting={false}
        queued={[]}
      />,
    );
    // when
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select DIG-44' }));
    // then
    expect(onToggle).toHaveBeenCalledWith('DIG-44');
    expect(onSelect).not.toHaveBeenCalled();
  });

  test.each([
    { selected: true, checked: true, highlighted: 'true' },
    { selected: false, checked: false, highlighted: undefined },
  ])('selected=$selected checks the box and highlights the tile', ({ selected, checked, highlighted }) => {
    // given
    render(
      <CardTile
        card={card('DIG-44', 'To Do')}
        selected={selected}
        onSelect={vi.fn()}
        onToggle={vi.fn()}
        onStart={null}
        starting={false}
        queued={[]}
      />,
    );
    // when
    const tile = screen.getByRole('button', { name: /^DIG-44/ });
    // then
    expect(screen.getByRole('checkbox', { name: 'Select DIG-44' })).toHaveProperty('checked', checked);
    expect(tile.dataset.highlighted).toBe(highlighted);
  });

  test.each([
    { name: 'a card with an epic', epic: { key: 'DIG-2', summary: 'Search', color: 'green' }, want: 'green' },
    { name: 'a card without an epic', epic: null, want: null },
  ])('$name shows the epic lozenge', ({ epic, want }) => {
    // given
    render(
      <CardTile
        card={card('DIG-44', 'To Do', { epic })}
        selected={false}
        onSelect={vi.fn()}
        onToggle={null}
        onStart={null}
        starting={false}
        queued={[]}
      />,
    );
    // when
    const lozenge = screen.getByRole('button', { name: /^DIG-44/ }).querySelector('[data-color]');
    // then
    expect(lozenge?.getAttribute('data-color') ?? null).toBe(want);
    expect(lozenge?.textContent ?? null).toBe(epic?.summary ?? null);
  });

  test('Start starts the card without selecting it', async () => {
    // given
    const onSelect = vi.fn();
    const onStart = vi.fn();
    render(
      <CardTile
        card={card('DIG-41', 'To Do')}
        selected={false}
        onSelect={onSelect}
        onToggle={vi.fn()}
        onStart={onStart}
        starting={false}
        queued={[]}
      />,
    );
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Start DIG-41' }));
    // then
    expect(onStart).toHaveBeenCalledWith('DIG-41');
    expect(onSelect).not.toHaveBeenCalled();
  });

  test('no onStart shows no Start', () => {
    // given
    // when
    render(
      <CardTile
        card={card('DIG-41', 'To Do')}
        selected={false}
        onSelect={vi.fn()}
        onToggle={vi.fn()}
        onStart={null}
        starting={false}
        queued={[]}
      />,
    );
    // then
    expect(screen.queryByRole('button', { name: /^Start/ })).not.toBeInTheDocument();
  });

  test('while starting, Start reads Starting… and is disabled', () => {
    // given
    // when
    render(
      <CardTile
        card={card('DIG-41', 'To Do')}
        selected={false}
        onSelect={vi.fn()}
        onToggle={vi.fn()}
        onStart={vi.fn()}
        starting
        queued={[]}
      />,
    );
    // then
    const start = screen.getByRole('button', { name: 'Start DIG-41' });
    expect(start).toHaveTextContent(/^Starting…$/);
    expect(start).toBeDisabled();
    expect(start).toHaveAttribute('aria-busy', 'true');
  });

  test('a queued card shows Queued #N instead of Start and no checkbox', () => {
    // given
    // when
    render(
      <CardTile
        card={card('DIG-44', 'To Do')}
        selected={false}
        onSelect={vi.fn()}
        onToggle={null}
        onStart={null}
        starting={false}
        queued={['DIG-40', 'DIG-44']}
      />,
    );
    // then
    expect(screen.getByText('Queued #2')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start DIG-44' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  test('a queued card offers move and remove controls', () => {
    // given
    // when
    render(
      <CardTile
        card={card('DIG-44', 'To Do')}
        selected={false}
        onSelect={vi.fn()}
        onToggle={null}
        onStart={null}
        starting={false}
        queued={['DIG-40', 'DIG-44']}
      />,
    );
    // then
    expect(screen.getByRole('button', { name: 'Move DIG-44 up' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Move DIG-44 down' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Remove DIG-44 from the queue' })).toBeInTheDocument();
  });

  test('a failed queue move shows its error outside the hover-only controls', async () => {
    // given
    fakeMaple({ tabs: { moveQueued: vi.fn(() => Promise.reject(new Error('moving card: boom'))) } });
    render(
      <CardTile
        card={card('DIG-44', 'To Do')}
        selected={false}
        onSelect={vi.fn()}
        onToggle={null}
        onStart={null}
        starting={false}
        queued={['DIG-40', 'DIG-44']}
      />,
    );
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Move DIG-44 up' }));
    // then
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('moving card: boom');
    expect(alert.closest(`.${styles.queueControls}`)).toBeNull();
  });

  test('a queued card hides the checkbox and Start it is given', () => {
    // given
    // when
    render(
      <CardTile
        card={card('DIG-44', 'To Do')}
        selected={false}
        onSelect={vi.fn()}
        onToggle={vi.fn()}
        onStart={vi.fn()}
        starting={false}
        queued={['DIG-44']}
      />,
    );
    // then
    expect(screen.getByText('Queued #1')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start DIG-44' })).not.toBeInTheDocument();
  });

  test('shows the assignee name', () => {
    // given
    const assigned = card('DIG-44', 'To Do', { assignee: { accountId: 'a1', name: 'Avery Hardin' } });
    // when
    render(
      <CardTile
        card={assigned}
        selected={false}
        onSelect={vi.fn()}
        onToggle={null}
        onStart={null}
        starting={false}
        queued={[]}
      />,
    );
    // then
    expect(screen.getByText('Avery Hardin')).toBeInTheDocument();
  });

  test('shows Unassigned for a card with no assignee', () => {
    // given
    // when
    render(
      <CardTile
        card={card('DIG-44', 'To Do')}
        selected={false}
        onSelect={vi.fn()}
        onToggle={null}
        onStart={null}
        starting={false}
        queued={[]}
      />,
    );
    // then
    expect(screen.getByText('Unassigned')).toBeInTheDocument();
  });

  test('the details row centers its items so the epic text sits in the middle', () => {
    // given
    const rule = /\.meta \{[^}]*\}/.exec(css)?.[0] ?? '';
    // when
    const centered = /align-items:\s*center/.test(rule);
    // then
    expect(centered).toBe(true);
  });
});
