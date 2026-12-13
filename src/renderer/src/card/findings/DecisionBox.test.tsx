import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DecisionInput } from '@shared/types/findings/decisionInput';
import type { Recommendation } from '@shared/types/findings/recommendation';
import type { Severity } from '@shared/types/findings/severity';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import type { Finding } from '@shared/types/findings/finding';
import { finding as fixture } from '@renderer/testing/findingsFixture';
import { DecisionBox } from './DecisionBox';

const FP = 'f'.repeat(64);

const WHY = 'Only Taylor can reach this.';

function finding(overrides: Partial<Finding> = {}): Finding {
  return fixture({ fingerprint: FP, ...overrides });
}

function suggesting(decision: Recommendation['decision'], overrides: Partial<Finding> = {}): Finding {
  return finding({ recommend: { decision, why: WHY }, ...overrides });
}

function fakeFindings() {
  const decide = vi.fn<
    (tabId: string, id: string, fingerprint: string, decision: DecisionInput | null) => Promise<void>
  >(() => Promise.resolve());
  const override = vi.fn<(tabId: string, id: string, fingerprint: string, severity: Severity | null) => Promise<void>>(
    () => Promise.resolve(),
  );
  fakeMaple({ findings: { decide, override } });
  return { decide, override };
}

async function openMenu(name = 'Decide ▾'): Promise<HTMLElement> {
  await userEvent.click(screen.getByRole('button', { name }));
  return screen.getByRole('menu');
}

async function pick(label: string, name = 'Decide ▾'): Promise<void> {
  const menu = await openMenu(name);
  await userEvent.click(within(menu).getByRole('menuitem', { name: new RegExp(`^${label}`) }));
}

async function pickSeverity(label: string, name = 'Decide ▾'): Promise<void> {
  const menu = await openMenu(name);
  await userEvent.click(within(menu).getByRole('menuitemradio', { name: label }));
}

const applied = { at: '2026-11-12T12:30:00.000Z', commit: 'abc1234', cardKey: null };

const decidedAt = '2026-11-12T12:00:00.000Z';

describe('DecisionBox', () => {
  test.each<{ label: string; decision: DecisionInput }>([
    { label: 'Fix now', decision: { kind: 'fix-now', reason: null } },
    { label: 'Fix later', decision: { kind: 'fix-later', reason: null } },
    { label: 'Not real', decision: { kind: 'not-real', reason: null } },
    { label: 'Accept risk', decision: { kind: 'accept-risk', reason: 'Only Taylor runs it' } },
  ])('$label in the menu calls decide', async ({ label, decision }) => {
    // given
    const { decide } = fakeFindings();
    render(<DecisionBox tabId="t1" finding={finding()} working={false} />);
    // when
    await pick(label);
    if (decision.kind === 'accept-risk') {
      const dialog = screen.getByRole('dialog', { name: 'Accept risk' });
      await userEvent.type(within(dialog).getByRole('textbox', { name: 'Reason' }), 'Only Taylor runs it');
      await userEvent.click(within(dialog).getByRole('button', { name: 'Accept risk' }));
    }
    // then
    expect(decide).toHaveBeenCalledWith('t1', 'F1', FP, decision);
  });

  test('Agree makes the suggested decision', async () => {
    // given
    const { decide } = fakeFindings();
    render(<DecisionBox tabId="t1" finding={suggesting('fix-later')} working={false} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Agree: Fix later' }));
    // then
    expect(screen.getByText('Claude suggests: fix later.')).toBeInTheDocument();
    expect(screen.getByText(WHY)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Agree: Fix later' })).toHaveAttribute('data-variant', 'primary');
    expect(decide).toHaveBeenCalledWith('t1', 'F1', FP, { kind: 'fix-later', reason: null });
  });

  test('Agree on a suggested accept risk opens the dialog prefilled with why', async () => {
    // given
    const { decide } = fakeFindings();
    render(<DecisionBox tabId="t1" finding={suggesting('accept-risk')} working={false} />);
    await userEvent.click(screen.getByRole('button', { name: 'Agree: Accept risk' }));
    const dialog = screen.getByRole('dialog', { name: 'Accept risk' });
    // when
    await userEvent.click(within(dialog).getByRole('button', { name: 'Accept risk' }));
    // then
    expect(decide).toHaveBeenCalledWith('t1', 'F1', FP, { kind: 'accept-risk', reason: WHY });
  });

  test('Accept risk from the menu opens an empty box when Claude suggested something else', async () => {
    // given
    fakeFindings();
    render(<DecisionBox tabId="t1" finding={suggesting('fix-now')} working={false} />);
    // when
    await pick('Accept risk', 'Decide differently ▾');
    // then
    const dialog = screen.getByRole('dialog', { name: 'Accept risk' });
    expect(within(dialog).getByRole('textbox', { name: 'Reason' })).toHaveValue('');
  });

  test('Decide differently lists the other decisions and severity', async () => {
    // given
    fakeFindings();
    render(<DecisionBox tabId="t1" finding={suggesting('fix-later')} working={false} />);
    // when
    const menu = await openMenu('Decide differently ▾');
    // then
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual([
      'Fix nowClaude fixes it in this pull request.',
      'Accept riskAsks why, then keeps your reason.',
      'Not realClaude got it wrong; drop it.',
    ]);
    expect(
      within(menu)
        .getAllByRole('menuitemradio')
        .map((item) => item.textContent),
    ).toEqual(['High', 'Medium', 'Low']);
  });

  test('without a suggestion the menu button reads Decide and lists all four', async () => {
    // given
    fakeFindings();
    render(<DecisionBox tabId="t1" finding={finding()} working={false} />);
    // when
    const menu = await openMenu();
    // then
    expect(screen.queryByText(/Claude suggests/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Agree/ })).not.toBeInTheDocument();
    expect(
      within(menu)
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual([
      'Fix nowClaude fixes it in this pull request.',
      'Fix laterFiles a card to fix it later.',
      'Accept riskAsks why, then keeps your reason.',
      'Not realClaude got it wrong; drop it.',
    ]);
  });

  test('a decided finding shows Decided with Change, and Change clears it', async () => {
    // given
    const { decide } = fakeFindings();
    const decision = { kind: 'accept-risk' as const, reason: 'Only Taylor runs it', decidedAt };
    render(<DecisionBox tabId="t1" finding={suggesting('fix-now', { decision })} working={false} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Change' }));
    // then
    expect(screen.getByText('Decided:')).toBeInTheDocument();
    expect(screen.getByText('Accept risk', { selector: 'span' })).toHaveAttribute('data-tone');
    expect(screen.getByText('Reason: Only Taylor runs it')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Agree/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(decide).toHaveBeenCalledWith('t1', 'F1', FP, null);
  });

  test('choosing a severity calls override', async () => {
    // given
    const { override } = fakeFindings();
    render(<DecisionBox tabId="t1" finding={finding({ severityOverride: 'medium' })} working={false} />);
    // when
    await pickSeverity('Low');
    // then
    expect(override).toHaveBeenCalledWith('t1', 'F1', FP, 'low');
  });

  test('clicking the current severity again clears the override', async () => {
    // given
    const { override } = fakeFindings();
    render(<DecisionBox tabId="t1" finding={finding({ severityOverride: 'medium' })} working={false} />);
    const menu = await openMenu();
    // when
    const current = within(menu).getByRole('menuitemradio', { name: 'Medium' });
    expect(current).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(current);
    // then
    expect(override).toHaveBeenCalledWith('t1', 'F1', FP, null);
  });

  test.each([
    { name: 'working', working: true, given: suggesting('fix-now'), reason: 'Claude is working' },
    { name: 'applied', working: false, given: suggesting('fix-now', { applied }), reason: 'Applied' },
  ])('the lock disables Agree and the menu and shows its reason when $name', ({ working, given, reason }) => {
    // given
    fakeFindings();
    // when
    render(<DecisionBox tabId="t1" finding={given} working={working} />);
    // then
    expect(screen.getByText(reason)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Agree: Fix now' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Decide differently ▾' })).toBeDisabled();
  });

  test('the lock disables Change and shows its reason', () => {
    // given
    fakeFindings();
    const decision = { kind: 'fix-later' as const, reason: null, decidedAt };
    // when
    render(<DecisionBox tabId="t1" finding={finding({ decision, applied })} working={false} />);
    // then
    expect(screen.getByText('Applied')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Change' })).toBeDisabled();
  });

  test('a decision waiting on IPC shows busy and blocks the others', async () => {
    // given
    fakeMaple({ findings: { decide: vi.fn(() => new Promise<void>(() => undefined)) } });
    render(<DecisionBox tabId="t1" finding={suggesting('fix-now')} working={false} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Agree: Fix now' }));
    // then
    expect(screen.getByRole('button', { name: 'Saving…' })).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Decide differently ▾' })).toBeDisabled();
  });

  test('a menu choice waiting on IPC shows busy on the menu button', async () => {
    // given
    fakeMaple({ findings: { decide: vi.fn(() => new Promise<void>(() => undefined)) } });
    render(<DecisionBox tabId="t1" finding={suggesting('fix-now')} working={false} />);
    // when
    await pick('Not real', 'Decide differently ▾');
    // then
    expect(screen.getByRole('button', { name: 'Saving…' })).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Agree: Fix now' })).toBeDisabled();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  test.each([
    {
      name: 'its error',
      error: "Error invoking remote method 'findings:decide': Error: deciding finding: Claude is working",
      want: 'deciding finding: Claude is working',
    },
    {
      name: 'the refusal for a changed finding',
      error: "Error invoking remote method 'findings:decide': Error: deciding finding: F1 changed since you opened it",
      want: 'deciding finding: F1 changed since you opened it',
    },
  ])('a failed decision shows $name', async ({ error, want }) => {
    // given
    fakeMaple({ findings: { decide: vi.fn(() => Promise.reject(new Error(error))) } });
    render(<DecisionBox tabId="t1" finding={suggesting('fix-now')} working={false} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Agree: Fix now' }));
    // then
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent(want);
    });
  });

  test('a finding with no fingerprint sends an empty one', async () => {
    // given
    const { decide, override } = fakeFindings();
    render(<DecisionBox tabId="t1" finding={fixture()} working={false} />);
    // when
    await pick('Fix now');
    await pickSeverity('Low');
    // then
    expect(decide).toHaveBeenCalledWith('t1', 'F1', '', { kind: 'fix-now', reason: null });
    expect(override).toHaveBeenCalledWith('t1', 'F1', '', 'low');
  });

  test('a failed Accept risk keeps the dialog open with the error inside it', async () => {
    // given
    fakeMaple({ findings: { decide: vi.fn(() => Promise.reject(new Error('saving findings: MPL-20.json: EACCES'))) } });
    render(<DecisionBox tabId="t1" finding={finding()} working={false} />);
    await pick('Accept risk');
    const dialog = screen.getByRole('dialog', { name: 'Accept risk' });
    await userEvent.type(within(dialog).getByRole('textbox', { name: 'Reason' }), 'Local only');
    // when
    await userEvent.click(within(dialog).getByRole('button', { name: 'Accept risk' }));
    // then
    await waitFor(() => {
      expect(within(dialog).getByRole('alert')).toHaveTextContent('saving findings: MPL-20.json: EACCES');
    });
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  test('a failed severity change shows its error', async () => {
    // given
    fakeMaple({
      findings: { override: vi.fn(() => Promise.reject(new Error('overriding severity: Claude is working'))) },
    });
    render(<DecisionBox tabId="t1" finding={finding()} working={false} />);
    // when
    await pickSeverity('Low');
    // then
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('overriding severity: Claude is working');
    });
  });

  test('a severity change waiting on IPC disables Agree and the menu', async () => {
    // given
    fakeMaple({ findings: { override: vi.fn(() => new Promise<void>(() => undefined)) } });
    render(<DecisionBox tabId="t1" finding={suggesting('fix-now')} working={false} />);
    // when
    await pickSeverity('Low', 'Decide differently ▾');
    // then
    expect(screen.getByRole('button', { name: 'Agree: Fix now' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
  });

  test('the menu button says it opens a menu and whether it is open', async () => {
    // given
    fakeFindings();
    render(<DecisionBox tabId="t1" finding={finding()} working={false} />);
    const button = screen.getByRole('button', { name: 'Decide ▾' });
    const closed = button.getAttribute('aria-expanded');
    // when
    await userEvent.click(button);
    // then
    expect(button).toHaveAttribute('aria-haspopup', 'menu');
    expect(closed).toBe('false');
    expect(button).toHaveAttribute('aria-expanded', 'true');
  });

  test('Change waiting on IPC shows Saving…', async () => {
    // given
    fakeMaple({ findings: { decide: vi.fn(() => new Promise<void>(() => undefined)) } });
    const decision = { kind: 'fix-later' as const, reason: null, decidedAt };
    render(<DecisionBox tabId="t1" finding={finding({ decision })} working={false} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Change' }));
    // then
    expect(screen.getByRole('button', { name: 'Saving…' })).toHaveAttribute('aria-busy', 'true');
  });

  test('a failed Change shows its error', async () => {
    // given
    fakeMaple({ findings: { decide: vi.fn(() => Promise.reject(new Error('deciding finding: Claude is working'))) } });
    const decision = { kind: 'fix-later' as const, reason: null, decidedAt };
    render(<DecisionBox tabId="t1" finding={finding({ decision })} working={false} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Change' }));
    // then
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('deciding finding: Claude is working');
    });
  });

  test('Escape closes the menu', async () => {
    // given
    fakeFindings();
    render(<DecisionBox tabId="t1" finding={finding()} working={false} />);
    await openMenu();
    // when
    await userEvent.keyboard('{Escape}');
    // then
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
