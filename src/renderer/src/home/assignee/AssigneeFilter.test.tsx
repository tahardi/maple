import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AssigneeFilter } from './AssigneeFilter';

const options = [
  { accountId: 'a1', name: 'Avery' },
  { accountId: 'b2', name: 'Blake' },
];

describe('AssigneeFilter', () => {
  test('lists Everyone, each person, then Unassigned', () => {
    // given
    // when
    render(<AssigneeFilter pick="everyone" options={options} onPick={vi.fn()} />);
    // then
    const select = screen.getByRole('combobox', { name: 'Filter by assignee' });
    expect(select).toHaveValue('everyone');
    expect(screen.getAllByRole('option').map((o) => [o.textContent, o.getAttribute('value')])).toEqual([
      ['Everyone', 'everyone'],
      ['Avery', 'a1'],
      ['Blake', 'b2'],
      ['Unassigned', 'unassigned'],
    ]);
  });

  test('choosing an option calls onPick with its value', async () => {
    // given
    const onPick = vi.fn();
    render(<AssigneeFilter pick="everyone" options={options} onPick={onPick} />);
    // when
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Filter by assignee' }), 'Blake');
    // then
    expect(onPick).toHaveBeenCalledWith('b2');
  });
});
