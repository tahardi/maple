import { render, screen } from '@testing-library/react';
import { PopOutButton } from './PopOutButton';

describe('PopOutButton', () => {
  test('is a ghost button', () => {
    // given
    const onClick = vi.fn();
    // when
    render(<PopOutButton name="Spike" onClick={onClick} />);
    // then
    expect(screen.getByRole('button', { name: 'Open Spike in notes window' })).toHaveAttribute('data-variant', 'ghost');
  });
});
