import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SettingsNav } from './SettingsNav';

const groups = [
  { heading: 'Maple', titles: ['General', 'Storage'] },
  { heading: 'Other', titles: ['Extras'] },
];

describe('SettingsNav', () => {
  test('lists every section under its heading and marks the current one', () => {
    // given
    const onPick = vi.fn();
    // when
    render(<SettingsNav groups={groups} active="Storage" onPick={onPick} />);
    // then
    const nav = screen.getByRole('navigation', { name: 'Settings sections' });
    const buttons = within(nav).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['General', 'Storage', 'Extras']);
    expect(within(nav).getByRole('heading', { name: 'Maple' })).toBeInTheDocument();
    expect(within(nav).getByRole('heading', { name: 'Other' })).toBeInTheDocument();
    expect(buttons.map((b) => b.getAttribute('aria-current'))).toEqual([null, 'true', null]);
  });

  test('picks the clicked section', async () => {
    // given
    const onPick = vi.fn();
    render(<SettingsNav groups={groups} active={null} onPick={onPick} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Extras' }));
    // then
    expect(onPick).toHaveBeenCalledWith('Extras');
  });
});
