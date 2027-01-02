import type { BacklogGroup } from '@shared/types/jira/backlogGroup';
import type { Sprint } from '@shared/types/jira/sprint';
import { render, screen, within } from '@testing-library/react';
import type { ComponentProps } from 'react';
import userEvent from '@testing-library/user-event';
import { card } from '@renderer/testing/sprintFixture';
import { Backlog } from './Backlog';
import { useBacklogFilter } from './useBacklogFilter';

const SEARCH = { key: 'HALO-2', summary: 'Search', color: 'purple' };
const AUTH = { key: 'HALO-3', summary: 'Auth', color: 'green' };

const SPRINT: Sprint = {
  id: 6,
  name: 'HALO Sprint 4',
  startDate: '2026-12-14',
  endDate: '2026-12-28',
  cards: [card('HALO-5', 'To Do', { epic: AUTH }), card('HALO-6', 'To Do', { epic: SEARCH })],
};

const GROUPS: BacklogGroup[] = [
  { epic: null, cards: [card('HALO-19', 'To Do', { points: null })] },
  { epic: SEARCH, cards: [card('HALO-11', 'To Do', { epic: SEARCH }), card('HALO-13', 'To Do', { epic: SEARCH })] },
];

function FilteredBacklog(props: Omit<ComponentProps<typeof Backlog>, 'filter'>) {
  const filter = useBacklogFilter('HALO', [...(props.sprint?.cards ?? []), ...props.groups.flatMap((g) => g.cards)]);
  return <Backlog {...props} filter={filter} />;
}

const keysIn = (region: string) =>
  within(screen.getByRole('region', { name: region }))
    .queryAllByRole('button')
    .map((b) => b.firstElementChild?.textContent);

const epics = () => within(screen.getByRole('navigation', { name: 'Epics' }));

describe('Backlog', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  test('remembers the picked epic and ticked statuses for the project', async () => {
    // given
    const { unmount } = render(<FilteredBacklog sprint={SPRINT} groups={GROUPS} onSelect={vi.fn()} />);
    await userEvent.click(epics().getByRole('button', { name: /^Search/ }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Done' }));
    unmount();
    // when
    render(<FilteredBacklog sprint={SPRINT} groups={GROUPS} onSelect={vi.fn()} />);
    // then
    expect(epics().getByRole('button', { pressed: true })).toHaveTextContent('Search');
    expect(screen.getByRole('checkbox', { name: 'Done' })).toBeChecked();
  });

  test('a remembered epic with no cards shows every card', () => {
    // given
    localStorage.setItem('maple.backlogEpic.HALO', 'HALO-99');
    // when
    render(<FilteredBacklog sprint={SPRINT} groups={GROUPS} onSelect={vi.fn()} />);
    // then
    expect(epics().getByRole('button', { pressed: true })).toHaveTextContent('All cards5');
    expect(keysIn('Backlog')).toEqual(['HALO-19', 'HALO-11', 'HALO-13']);
  });

  test('lists the sprint block, then the backlog block', () => {
    // given
    render(<FilteredBacklog sprint={SPRINT} groups={GROUPS} onSelect={vi.fn()} />);
    // when
    const regions = screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'));
    // then
    expect(regions).toEqual(['HALO Sprint 4', 'Backlog']);
    expect(screen.getByRole('heading', { name: 'HALO Sprint 4 2 cards' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Backlog (3)' })).toBeInTheDocument();
    expect(keysIn('HALO Sprint 4')).toEqual(['HALO-5', 'HALO-6']);
    expect(keysIn('Backlog')).toEqual(['HALO-19', 'HALO-11', 'HALO-13']);
  });

  test('shows only To Do cards until other statuses are ticked', async () => {
    // given
    const cards = [card('HALO-5', 'In Progress'), card('HALO-6', 'Done'), card('HALO-7', 'To Do')];
    render(<FilteredBacklog sprint={{ ...SPRINT, cards }} groups={[]} onSelect={vi.fn()} />);
    expect(keysIn('HALO Sprint 4')).toEqual(['HALO-7']);
    expect(epics().getByRole('button', { name: /^All cards/ })).toHaveTextContent('All cards1');
    // when
    await userEvent.click(screen.getByRole('checkbox', { name: 'In Progress' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Done' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'To Do' }));
    // then
    expect(keysIn('HALO Sprint 4')).toEqual(['HALO-5', 'HALO-6']);
    expect(epics().getByRole('button', { name: /^All cards/ })).toHaveTextContent('All cards2');
    expect(screen.getByRole('checkbox', { name: 'In Review' })).not.toBeChecked();
  });

  test('the epic panel lists every epic with its count, named epics first', () => {
    // given
    render(<FilteredBacklog sprint={SPRINT} groups={GROUPS} onSelect={vi.fn()} />);
    // when
    const items = epics().getAllByRole('button');
    // then
    expect(items.map((i) => i.textContent)).toEqual(['All cards5', 'Auth1', 'Search3', 'No epic1']);
    expect(items.map((i) => i.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false', 'false']);
  });

  test.each([
    { epic: 'Search', sprint: ['HALO-6'], backlog: ['HALO-11', 'HALO-13'], empty: 0 },
    { epic: 'No epic', sprint: [], backlog: ['HALO-19'], empty: 1 },
  ])('picking $epic shows only its cards', async ({ epic, sprint, backlog, empty }) => {
    // given
    render(<FilteredBacklog sprint={SPRINT} groups={GROUPS} onSelect={vi.fn()} />);
    // when
    await userEvent.click(epics().getByRole('button', { name: new RegExp(`^${epic}`) }));
    // then
    expect(epics().getByRole('button', { pressed: true })).toHaveTextContent(epic);
    expect(keysIn('HALO Sprint 4')).toEqual(sprint);
    expect(keysIn('Backlog')).toEqual(backlog);
    expect(screen.queryAllByText('No sprint cards here')).toHaveLength(empty);
  });

  test('picking the picked epic again shows every card', async () => {
    // given
    render(<FilteredBacklog sprint={SPRINT} groups={GROUPS} onSelect={vi.fn()} />);
    await userEvent.click(epics().getByRole('button', { name: /^Search/ }));
    // when
    await userEvent.click(epics().getByRole('button', { name: /^Search/ }));
    // then
    expect(epics().getByRole('button', { pressed: true })).toHaveTextContent('All cards5');
    expect(screen.getByText('Backlog (3)')).toBeInTheDocument();
  });

  test('the picked epic stays in the panel when the status filter hides its cards', async () => {
    // given
    render(<FilteredBacklog sprint={SPRINT} groups={GROUPS} onSelect={vi.fn()} />);
    await userEvent.click(epics().getByRole('button', { name: /^Search/ }));
    // when
    await userEvent.click(screen.getByRole('checkbox', { name: 'To Do' }));
    // then
    const items = epics().getAllByRole('button');
    expect(items.map((i) => i.textContent)).toEqual(['All cards0', 'Search0']);
  });

  test('a picked epic whose last card leaves shows every card again', async () => {
    // given
    const { rerender } = render(<FilteredBacklog sprint={SPRINT} groups={GROUPS} onSelect={vi.fn()} />);
    await userEvent.click(epics().getByRole('button', { name: /^Auth/ }));
    expect(screen.getByRole('heading', { name: 'HALO Sprint 4 1 card' })).toBeInTheDocument();
    // when
    rerender(<FilteredBacklog sprint={{ ...SPRINT, cards: [] }} groups={GROUPS} onSelect={vi.fn()} />);
    // then
    expect(epics().getByRole('button', { pressed: true })).toHaveTextContent('All cards3');
    expect(keysIn('Backlog')).toEqual(['HALO-19', 'HALO-11', 'HALO-13']);
  });

  test('each row shows its key, summary, labels, epic, status, and points', () => {
    // given
    render(<FilteredBacklog sprint={null} groups={GROUPS} onSelect={vi.fn()} />);
    // when
    const items = screen.getAllByRole('listitem');
    // then
    expect(items.map((i) => i.textContent)).toEqual([
      'HALO-19Summary of HALO-19parallelizableTo Do',
      'HALO-11Summary of HALO-11parallelizableSearchTo Do3 pts',
      'HALO-13Summary of HALO-13parallelizableSearchTo Do3 pts',
    ]);
  });

  test('highlights the given keys', () => {
    // given
    render(<FilteredBacklog sprint={null} groups={GROUPS} highlighted={['HALO-11']} onSelect={vi.fn()} />);
    // when
    const items = screen.getAllByRole('listitem');
    // then
    expect(items.map((i) => i.getAttribute('data-highlighted'))).toEqual([null, 'true', null]);
  });

  test('clicking a card calls onSelect with its key', async () => {
    // given
    const onSelect = vi.fn();
    render(<FilteredBacklog sprint={SPRINT} groups={GROUPS} onSelect={onSelect} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: /^HALO-5/ }));
    await userEvent.click(screen.getByRole('button', { name: /^HALO-13/ }));
    // then
    expect(onSelect.mock.calls).toEqual([['HALO-5'], ['HALO-13']]);
  });

  test('only backlog cards can be ticked, and ticking calls onToggle', async () => {
    // given
    const onSelect = vi.fn();
    const onToggle = vi.fn();
    render(
      <FilteredBacklog sprint={SPRINT} groups={GROUPS} picked={['HALO-13']} onSelect={onSelect} onToggle={onToggle} />,
    );
    // when
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select HALO-11' }));
    // then
    const boxes = screen.getAllByRole<HTMLInputElement>('checkbox', { name: /^Select/ });
    expect(boxes.map((b) => [b.getAttribute('aria-label'), b.checked])).toEqual([
      ['Select HALO-19', false],
      ['Select HALO-11', false],
      ['Select HALO-13', true],
    ]);
    expect(onToggle).toHaveBeenCalledWith('HALO-11');
    expect(onSelect).not.toHaveBeenCalled();
  });

  test('shows no checkboxes without onToggle', () => {
    // given
    render(<FilteredBacklog sprint={SPRINT} groups={GROUPS} picked={['HALO-13']} onSelect={vi.fn()} />);
    // when
    const boxes = screen.getAllByRole('checkbox');
    // then
    expect(boxes.map((b) => b.closest('label')?.textContent)).toEqual(['To Do', 'In Progress', 'In Review', 'Done']);
  });

  test('a queued row shows Queued #N', () => {
    // given
    render(<FilteredBacklog sprint={null} groups={GROUPS} queued={['BEAR-7', 'HALO-13']} onSelect={vi.fn()} />);
    // when
    const items = screen.getAllByRole('listitem');
    // then
    expect(items.map((i) => /Queued #\d/.exec(i.textContent)?.[0])).toEqual([undefined, undefined, 'Queued #2']);
  });

  test('shows nothing to plan when the backlog is empty', () => {
    // given
    render(<FilteredBacklog sprint={null} groups={[]} onSelect={vi.fn()} />);
    // when
    const heading = screen.getByText('Backlog (0)');
    // then
    expect(heading).toBeInTheDocument();
    expect(screen.getByText('Nothing in the backlog')).toBeInTheDocument();
  });
});
