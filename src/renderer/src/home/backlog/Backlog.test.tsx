import type { BacklogGroup } from '@shared/types/jira/backlogGroup';
import type { Sprint } from '@shared/types/jira/sprint';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { card } from '@renderer/testing/sprintFixture';
import { Backlog } from './Backlog';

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
  { epic: SEARCH, cards: [card('HALO-11', 'To Do', { epic: SEARCH }), card('HALO-13', 'To Do', { epic: SEARCH })] },
  { epic: null, cards: [card('HALO-19', 'To Do', { points: null, epic: null })] },
];

function keysIn(name: string): string[] {
  return within(screen.getByRole('region', { name }))
    .getAllByRole('button')
    .map((b) => b.textContent.split(/(?<=\d)(?=[A-Z])/)[0]);
}

describe('Backlog', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  test('remembers the picked epic and ticked statuses for the project', async () => {
    // given
    const { unmount } = render(<Backlog projectKey="HALO" sprint={SPRINT} groups={GROUPS} onSelect={vi.fn()} />);
    await userEvent.click(
      within(screen.getByRole('navigation', { name: 'Epics' })).getByRole('button', { name: /^Search/ }),
    );
    await userEvent.click(screen.getByRole('checkbox', { name: 'Done' }));
    unmount();
    // when
    render(<Backlog projectKey="HALO" sprint={SPRINT} groups={GROUPS} onSelect={vi.fn()} />);
    // then
    const search = within(screen.getByRole('navigation', { name: 'Epics' })).getByRole('button', { name: /^Search/ });
    expect(search).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('checkbox', { name: 'Done' })).toBeChecked();
    expect(keysIn('Backlog')).toEqual(['HALO-11', 'HALO-13']);
  });

  test('lists the sprint block, then the backlog block', () => {
    // given
    render(<Backlog projectKey="HALO" sprint={SPRINT} groups={GROUPS} onSelect={vi.fn()} />);
    // when
    const regions = screen.getAllByRole('region').map((r) => r.getAttribute('aria-label'));
    // then
    expect(regions).toEqual(['HALO Sprint 4', 'Backlog']);
    expect(keysIn('HALO Sprint 4')).toEqual(['HALO-5', 'HALO-6']);
    expect(keysIn('Backlog')).toEqual(['HALO-11', 'HALO-13', 'HALO-19']);
    expect(screen.getByText('Backlog (3)')).toBeInTheDocument();
  });

  test('shows only To Do cards until other statuses are ticked', async () => {
    // given
    const sprint = {
      ...SPRINT,
      cards: [card('HALO-5', 'In Progress'), card('HALO-6', 'Done'), card('HALO-7', 'To Do')],
    };
    render(<Backlog projectKey="HALO" sprint={sprint} groups={[]} onSelect={vi.fn()} />);
    expect(keysIn('HALO Sprint 4')).toEqual(['HALO-7']);
    // when
    await userEvent.click(screen.getByRole('checkbox', { name: 'In Progress' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'Done' }));
    await userEvent.click(screen.getByRole('checkbox', { name: 'To Do' }));
    // then
    expect(keysIn('HALO Sprint 4')).toEqual(['HALO-5', 'HALO-6']);
    expect(screen.getByRole('checkbox', { name: 'In Review' })).not.toBeChecked();
  });

  test('the epic panel lists every epic with its count, named epics first', () => {
    // given
    render(<Backlog projectKey="HALO" sprint={SPRINT} groups={GROUPS} onSelect={vi.fn()} />);
    // when
    const items = within(screen.getByRole('navigation', { name: 'Epics' })).getAllByRole('button');
    // then
    expect(items.map((i) => i.textContent)).toEqual(['All cards5', 'Auth1', 'Search3', 'No epic1']);
    expect(items[0]).toHaveAttribute('aria-pressed', 'true');
  });

  test.each([
    { epic: 'Search', sprint: ['HALO-6'], backlog: ['HALO-11', 'HALO-13'] },
    { epic: 'No epic', sprint: [], backlog: ['HALO-19'] },
  ])('picking $epic shows only its cards', async ({ epic, sprint, backlog }) => {
    // given
    render(<Backlog projectKey="HALO" sprint={SPRINT} groups={GROUPS} onSelect={vi.fn()} />);
    const panel = screen.getByRole('navigation', { name: 'Epics' });
    // when
    await userEvent.click(within(panel).getByRole('button', { name: new RegExp(`^${epic}`) }));
    // then
    const inSprint = within(screen.getByRole('region', { name: 'HALO Sprint 4' })).queryAllByRole('button');
    expect(inSprint.map((b) => b.textContent.slice(0, b.textContent.indexOf('Summary')))).toEqual(sprint);
    expect(keysIn('Backlog')).toEqual(backlog);
  });

  test('picking the picked epic again shows every card', async () => {
    // given
    render(<Backlog projectKey="HALO" sprint={SPRINT} groups={GROUPS} onSelect={vi.fn()} />);
    const panel = screen.getByRole('navigation', { name: 'Epics' });
    await userEvent.click(within(panel).getByRole('button', { name: /^Search/ }));
    // when
    await userEvent.click(within(panel).getByRole('button', { name: /^Search/ }));
    // then
    expect(screen.getByText('Backlog (3)')).toBeInTheDocument();
  });

  test('each row shows its key, summary, epic, status, and points', () => {
    // given
    render(<Backlog projectKey="HALO" sprint={null} groups={GROUPS} onSelect={vi.fn()} />);
    // when
    const items = screen.getAllByRole('listitem');
    // then
    expect(items.map((i) => i.textContent)).toEqual([
      'HALO-11Summary of HALO-11SearchTo Do3 pts',
      'HALO-13Summary of HALO-13SearchTo Do3 pts',
      'HALO-19Summary of HALO-19To Do',
    ]);
  });

  test('highlights the given keys', () => {
    // given
    render(<Backlog projectKey="HALO" sprint={null} groups={GROUPS} highlighted={['HALO-13']} onSelect={vi.fn()} />);
    // when
    const items = screen.getAllByRole('listitem');
    // then
    expect(items.map((i) => i.getAttribute('data-highlighted'))).toEqual([null, 'true', null]);
  });

  test('clicking a card calls onSelect with its key', async () => {
    // given
    const onSelect = vi.fn();
    render(<Backlog projectKey="HALO" sprint={SPRINT} groups={GROUPS} onSelect={onSelect} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: /^HALO-5/ }));
    // then
    expect(onSelect).toHaveBeenCalledWith('HALO-5');
  });

  test('only backlog cards can be ticked, and ticking calls onToggle', async () => {
    // given
    const onSelect = vi.fn();
    const onToggle = vi.fn();
    render(
      <Backlog
        projectKey="HALO"
        sprint={SPRINT}
        groups={GROUPS}
        picked={['HALO-13']}
        onSelect={onSelect}
        onToggle={onToggle}
      />,
    );
    // when
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select HALO-11' }));
    // then
    const boxes = within(screen.getByRole('region', { name: 'Backlog' })).getAllByRole<HTMLInputElement>('checkbox');
    expect(boxes.map((b) => [b.getAttribute('aria-label'), b.checked])).toEqual([
      ['Select HALO-11', false],
      ['Select HALO-13', true],
      ['Select HALO-19', false],
    ]);
    expect(onToggle).toHaveBeenCalledWith('HALO-11');
    expect(onSelect).not.toHaveBeenCalled();
  });

  test('shows no checkboxes without onToggle', () => {
    // given
    render(<Backlog projectKey="HALO" sprint={SPRINT} groups={GROUPS} onSelect={vi.fn()} />);
    // when
    const boxes = screen.getAllByRole('checkbox').map((b) => b.closest('label')?.textContent);
    // then
    expect(boxes).toEqual(['To Do', 'In Progress', 'In Review', 'Done']);
  });

  test('a queued row shows Queued #N', () => {
    // given
    const groups: BacklogGroup[] = [{ epic: null, cards: [card('DIG-50', 'To Do'), card('DIG-51', 'To Do')] }];
    // when
    render(
      <Backlog projectKey="HALO" sprint={null} groups={groups} queued={['BEAR-7', 'DIG-51']} onSelect={vi.fn()} />,
    );
    // then
    expect(screen.getByRole('button', { name: /^DIG-51/ }).closest('li')).toHaveTextContent('Queued #2');
    expect(screen.getByRole('button', { name: /^DIG-50/ }).closest('li')).not.toHaveTextContent(/Queued/);
  });

  test('shows nothing to plan when the backlog is empty', () => {
    // given
    // when
    render(<Backlog projectKey="HALO" sprint={null} groups={[]} onSelect={vi.fn()} />);
    // then
    expect(screen.getByText('Backlog (0)')).toBeInTheDocument();
    expect(screen.getByText('Nothing in the backlog')).toBeInTheDocument();
  });
});
