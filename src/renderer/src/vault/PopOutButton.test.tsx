import { render, screen } from '@testing-library/react';
import { PopOutButton } from './PopOutButton';
import css from './PopOutButton.module.css?raw';

describe('PopOutButton', () => {
  test('is a ghost button', () => {
    // given
    const onClick = vi.fn();
    // when
    render(<PopOutButton name="Spike" onClick={onClick} />);
    // then
    expect(screen.getByRole('button', { name: 'Open Spike in notes window' })).toHaveAttribute('data-variant', 'ghost');
  });

  test('brightens its muted arrow on hover without a fill', () => {
    // given
    const hover = /\.popOut:hover \{([^}]*)\}/;
    // when
    const rule = hover.exec(css)?.[1] ?? '';
    // then
    expect(rule).toMatch(/color: var\(--text-strong\)/);
    expect(rule).not.toMatch(/background/);
  });
});
