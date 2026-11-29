import type { BacklogGroup } from '@shared/types/jira/backlogGroup';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { card } from '@renderer/testing/sprintFixture';
import { Backlog } from './Backlog';

const GROUPS: BacklogGroup[] = [
  {
    epic: { key: 'HALO-2', summary: 'Search', color: 'purple' },
    cards: [card('HALO-11', 'To Do'), card('HALO-13', 'To Do')],
  },
  { epic: null, cards: [card('HALO-19', 'To Do', { points: null })] },
];

const DRAG = { size: 25, start: vi.fn(), reset: vi.fn() };

describe('Backlog', () => {
  test('shows the card count and groups cards under each epic', () => {
    // given
    render(<Backlog groups={GROUPS} onSelect={vi.fn()} drag={DRAG} />);
    // when
    const headings = screen.getAllByRole('heading', { level: 3, hidden: true });
    // then
    expect(screen.getByText('Backlog (3)')).toBeInTheDocument();
    expect(headings.map((h) => h.textContent)).toEqual(['HALO-2 Search', 'No epic']);
  });

  test('colors each epic heading', () => {
    // given
    render(<Backlog groups={GROUPS} onSelect={vi.fn()} drag={DRAG} />);
    // when
    const heading = screen.getByRole('heading', { level: 3, name: /^HALO-2/, hidden: true });
    // then
    expect(within(heading).getByText('Search')).toHaveAttribute('data-color', 'purple');
  });

  test('each card shows key, summary, and points', () => {
    // given
    render(<Backlog groups={GROUPS} onSelect={vi.fn()} drag={DRAG} />);
    // when
    const items = screen.getAllByRole('listitem', { hidden: true });
    // then
    expect(items.map((i) => i.textContent)).toEqual([
      'HALO-11Summary of HALO-113 pts',
      'HALO-13Summary of HALO-133 pts',
      'HALO-19Summary of HALO-19',
    ]);
  });

  test('highlights the given keys', () => {
    // given
    render(<Backlog groups={GROUPS} highlighted={['HALO-13']} onSelect={vi.fn()} drag={DRAG} />);
    // when
    const items = screen.getAllByRole('listitem', { hidden: true });
    // then
    expect(items.map((i) => i.getAttribute('data-highlighted'))).toEqual([null, 'true', null]);
  });

  test('clicking a card calls onSelect with its key', async () => {
    // given
    const onSelect = vi.fn();
    render(<Backlog groups={GROUPS} onSelect={onSelect} drag={DRAG} />);
    await userEvent.click(screen.getByText('Backlog (3)'));
    // when
    await userEvent.click(screen.getByRole('button', { name: /HALO-13/ }));
    // then
    expect(onSelect).toHaveBeenCalledWith('HALO-13');
  });

  test('ticking a card calls onToggle with its key', async () => {
    // given
    const onSelect = vi.fn();
    const onToggle = vi.fn();
    render(<Backlog groups={GROUPS} onSelect={onSelect} onToggle={onToggle} drag={DRAG} />);
    await userEvent.click(screen.getByText('Backlog (3)'));
    // when
    await userEvent.click(screen.getByRole('checkbox', { name: 'Select HALO-13' }));
    // then
    expect(onToggle).toHaveBeenCalledWith('HALO-13');
    expect(onSelect).not.toHaveBeenCalled();
  });

  test('ticks the picked keys', () => {
    // given
    render(<Backlog groups={GROUPS} picked={['HALO-13']} onSelect={vi.fn()} onToggle={vi.fn()} drag={DRAG} />);
    // when
    const boxes = screen.getAllByRole<HTMLInputElement>('checkbox', { hidden: true });
    // then
    expect(boxes.map((b) => [b.getAttribute('aria-label'), b.checked])).toEqual([
      ['Select HALO-11', false],
      ['Select HALO-13', true],
      ['Select HALO-19', false],
    ]);
  });

  test('a queued row can be ticked and keeps its Queued badge', async () => {
    // given
    render(<Backlog groups={GROUPS} queued={['HALO-13']} onSelect={vi.fn()} onToggle={vi.fn()} drag={DRAG} />);
    // when
    await userEvent.click(screen.getByText('Backlog (3)'));
    // then
    const row = screen.getByRole('checkbox', { name: 'Select HALO-13' }).closest('li');
    expect(row).toHaveTextContent('Queued #1');
  });

  test('shows no checkboxes without onToggle', () => {
    // given
    render(<Backlog groups={GROUPS} picked={['HALO-13']} onSelect={vi.fn()} drag={DRAG} />);
    // when
    const boxes = screen.queryAllByRole('checkbox', { hidden: true });
    // then
    expect(boxes).toEqual([]);
  });

  test('shows nothing to plan when the backlog is empty', () => {
    // given
    render(<Backlog groups={[]} onSelect={vi.fn()} drag={DRAG} />);
    // when
    const summary = screen.getByText('Backlog (0)');
    // then
    expect(summary).toBeInTheDocument();
    expect(screen.getByText('Nothing in the backlog')).toBeInTheDocument();
  });

  test('shows the resize handle only while the backlog is open', async () => {
    // given
    render(<Backlog groups={GROUPS} onSelect={vi.fn()} drag={DRAG} />);
    expect(screen.queryByRole('separator', { name: 'Resize backlog' })).not.toBeInTheDocument();
    // when
    await userEvent.click(screen.getByText('Backlog (3)'));
    // then
    expect(await screen.findByRole('separator', { name: 'Resize backlog' })).toBeInTheDocument();
    // when
    await userEvent.click(screen.getByText('Backlog (3)'));
    // then
    await waitFor(() => {
      expect(screen.queryByRole('separator', { name: 'Resize backlog' })).not.toBeInTheDocument();
    });
  });

  test('caps the open backlog at the given height', async () => {
    // given
    render(<Backlog groups={GROUPS} onSelect={vi.fn()} drag={DRAG} />);
    // when
    await userEvent.click(screen.getByText('Backlog (3)'));
    const backlog = screen.getByText('Backlog (3)').parentElement;
    // then
    expect(backlog).toHaveAttribute('open');
    expect(backlog).toHaveStyle({ maxHeight: '25%' });
  });

  test('a queued row shows Queued #N', async () => {
    // given
    const groups: BacklogGroup[] = [{ epic: null, cards: [card('DIG-50', 'To Do'), card('DIG-51', 'To Do')] }];
    render(<Backlog groups={groups} queued={['BEAR-7', 'DIG-51']} onSelect={vi.fn()} drag={DRAG} />);
    // when
    await userEvent.click(screen.getByText('Backlog (2)'));
    // then
    expect(screen.getByRole('button', { name: /^DIG-51/ }).closest('li')).toHaveTextContent('Queued #2');
    expect(screen.getByRole('button', { name: /^DIG-50/ }).closest('li')).not.toHaveTextContent(/Queued/);
  });
});
