import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { finding, glance } from '@renderer/testing/findingsFixture';
import { FindingRow } from './FindingRow';

describe('FindingRow', () => {
  test.each([
    {
      name: 'the suggestion',
      given: finding({ recommend: glance.recommend, severityOverride: 'medium' }),
      tone: 'warning',
      text: 'mediumBranch name reaches a shellSuggests: Fix now',
    },
    { name: 'no note for an old finding', given: finding(), tone: 'danger', text: 'highBranch name reaches a shell' },
  ])('shows severity, title, and $name', async ({ given, tone, text }) => {
    // given
    const onOpen = vi.fn();
    render(<FindingRow finding={given} onOpen={onOpen} />);
    const row = screen.getByRole('button', { name: /Branch name reaches a shell/ });
    // when
    await userEvent.click(row);
    // then
    expect(row.querySelector('[data-tone]')).toHaveAttribute('data-tone', tone);
    expect(row.textContent).toBe(text);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  test.each([
    {
      name: 'a suggestion',
      given: finding(glance),
      text: `high${glance.headline}Suggests: Fix now`,
    },
    {
      name: 'a decision',
      given: finding({ ...glance, decision: { kind: 'not-real', reason: null, decidedAt: '2026-11-12T12:00:00Z' } }),
      text: `high${glance.headline}Not real`,
    },
  ])("shows the headline and Claude's suggestion: $name", ({ given, text }) => {
    // given
    // when
    render(<FindingRow finding={given} onOpen={vi.fn()} />);
    // then
    expect(screen.getByRole('button').textContent).toBe(text);
  });
});
