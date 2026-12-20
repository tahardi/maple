import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SettingsNav } from './SettingsNav';

const groups = [
  { heading: 'Maple', titles: ['General', 'Dictation'] },
  { heading: 'Anchorhold', titles: ['Anchorhold vaults'] },
];

describe('SettingsNav', () => {
  test('lists every section under its heading and marks the current one', () => {
    // given
    const onPick = vi.fn();
    // when
    render(<SettingsNav groups={groups} active="Dictation" onPick={onPick} />);
    // then
    const nav = screen.getByRole('navigation', { name: 'Settings sections' });
    expect(
      within(nav)
        .getAllByRole('button')
        .map((b) => b.textContent),
    ).toEqual(['General', 'Dictation', 'Anchorhold vaults']);
    expect(within(nav).getByText('Anchorhold')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Dictation' })).toHaveAttribute('aria-current', 'true');
  });

  test('picks the clicked section', async () => {
    // given
    const onPick = vi.fn();
    render(<SettingsNav groups={groups} active={null} onPick={onPick} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Anchorhold vaults' }));
    // then
    expect(onPick).toHaveBeenCalledWith('Anchorhold vaults');
  });
});
