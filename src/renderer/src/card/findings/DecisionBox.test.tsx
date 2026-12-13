import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DecisionInput } from '@shared/types/findings/decisionInput';
import type { FindingDecision } from '@shared/types/findings/findingDecision';
import type { Recommendation } from '@shared/types/findings/recommendation';
import type { Severity } from '@shared/types/findings/severity';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import type { Finding } from '@shared/types/findings/finding';
import { finding as fixture } from '@renderer/testing/findingsFixture';
import { DecisionBox } from './DecisionBox';

const FP = 'f'.repeat(64);

const WHY = 'Only Taylor can reach this.';

const decidedAt = '2026-11-12T12:00:00.000Z';

const applied = { at: '2026-11-12T12:30:00.000Z', commit: 'abc1234', cardKey: null };

function finding(overrides: Partial<Finding> = {}): Finding {
  return fixture({ fingerprint: FP, ...overrides });
}

function suggesting(decision: Recommendation['decision'], overrides: Partial<Finding> = {}): Finding {
  return finding({ recommend: { decision, why: WHY }, ...overrides });
}

function decidedAs(kind: FindingDecision['kind'], reason: string | null = null): Partial<Finding> {
  return { decision: { kind, reason, decidedAt } };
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

async function openMenu(name: string): Promise<HTMLElement> {
  await userEvent.click(screen.getByRole('button', { name }));
  return screen.getByRole('menu');
}

async function pick(button: string, label: string): Promise<void> {
  const menu = await openMenu(button);
  await userEvent.click(within(menu).getByRole('menuitemradio', { name: new RegExp(`^${label}`) }));
}

async function pickSeverity(button: string, label: string): Promise<void> {
  const menu = await openMenu(button);
  await userEvent.click(within(menu).getByRole('menuitemradio', { name: label }));
}

describe('DecisionBox', () => {
  test.each<{ name: string; given: Finding; label: string }>([
    { name: 'the suggestion', given: suggesting('fix-later'), label: 'Fix later ▾' },
    {
      name: 'the decision over the suggestion',
      given: suggesting('fix-later', decidedAs('not-real')),
      label: 'Not real ▾',
    },
    { name: 'Choose without either', given: finding(), label: 'Choose ▾' },
  ])('one blue button shows $name', ({ given, label }) => {
    // given
    fakeFindings();
    // when
    render(<DecisionBox tabId="t1" finding={given} working={false} />);
    // then
    const buttons = screen.getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual([label]);
    expect(buttons[0]).toHaveAttribute('data-variant', 'primary');
    expect(screen.queryByText(/Agree/)).not.toBeInTheDocument();
  });

  test("shows Claude's suggestion with its reason", () => {
    // given
    fakeFindings();
    // when
    render(<DecisionBox tabId="t1" finding={suggesting('fix-later')} working={false} />);
    // then
    expect(screen.getByText('Claude suggests: fix later.')).toBeInTheDocument();
    expect(screen.getByText(WHY)).toBeInTheDocument();
  });

  test('the menu lists all four decisions with the current one checked, then severity', async () => {
    // given
    fakeFindings();
    render(<DecisionBox tabId="t1" finding={suggesting('fix-later')} working={false} />);
    // when
    const menu = await openMenu('Fix later ▾');
    // then
    const items = within(menu).getAllByRole('menuitemradio');
    expect(items.map((item) => [item.textContent, item.getAttribute('aria-checked')])).toEqual([
      ['Fix nowClaude fixes it in this pull request.', 'false'],
      ['Fix laterFiles a card to fix it later.', 'true'],
      ['Accept riskAsks why, then keeps your reason.', 'false'],
      ['Not realClaude got it wrong; drop it.', 'false'],
      ['High', 'false'],
      ['Medium', 'false'],
      ['Low', 'false'],
    ]);
  });

  test.each<{ label: string; decision: DecisionInput }>([
    { label: 'Fix now', decision: { kind: 'fix-now', reason: null } },
    { label: 'Fix later', decision: { kind: 'fix-later', reason: null } },
    { label: 'Not real', decision: { kind: 'not-real', reason: null } },
    { label: 'Accept risk', decision: { kind: 'accept-risk', reason: 'Only Taylor runs it' } },
  ])('choosing $label calls decide', async ({ label, decision }) => {
    // given
    const { decide } = fakeFindings();
    render(<DecisionBox tabId="t1" finding={finding()} working={false} />);
    // when
    await pick('Choose ▾', label);
    if (decision.kind === 'accept-risk') {
      const dialog = screen.getByRole('dialog', { name: 'Accept risk' });
      await userEvent.type(within(dialog).getByRole('textbox', { name: 'Reason' }), 'Only Taylor runs it');
      await userEvent.click(within(dialog).getByRole('button', { name: 'Accept risk' }));
    }
    // then
    expect(decide).toHaveBeenCalledWith('t1', 'F1', FP, decision);
  });

  test('choosing the current option changes nothing', async () => {
    // given
    const { decide } = fakeFindings();
    render(<DecisionBox tabId="t1" finding={suggesting('fix-later', decidedAs('fix-later'))} working={false} />);
    // when
    await pick('Fix later ▾', 'Fix later');
    // then
    expect(decide).not.toHaveBeenCalled();
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  test.each<{ name: string; given: Finding; button: string; value: string }>([
    {
      name: "Claude's reason for a suggested accept risk",
      given: suggesting('accept-risk'),
      button: 'Accept risk ▾',
      value: WHY,
    },
    { name: 'an empty box for another suggestion', given: suggesting('fix-now'), button: 'Fix now ▾', value: '' },
    { name: 'an empty box without a suggestion', given: finding(), button: 'Choose ▾', value: '' },
  ])('choosing Accept risk opens $name', async ({ given, button, value }) => {
    // given
    fakeFindings();
    render(<DecisionBox tabId="t1" finding={given} working={false} />);
    // when
    await pick(button, 'Accept risk');
    // then
    const dialog = screen.getByRole('dialog', { name: 'Accept risk' });
    expect(within(dialog).getByRole('textbox', { name: 'Reason' })).toHaveValue(value);
  });

  test('a chosen accept risk shows its reason', () => {
    // given
    fakeFindings();
    // when
    render(
      <DecisionBox tabId="t1" finding={finding(decidedAs('accept-risk', 'Only Taylor runs it'))} working={false} />,
    );
    // then
    expect(screen.getByRole('button', { name: 'Accept risk ▾' })).toBeInTheDocument();
    expect(screen.getByText('Reason: Only Taylor runs it')).toBeInTheDocument();
  });

  test('a decided finding can still change its severity', async () => {
    // given
    const { override } = fakeFindings();
    render(<DecisionBox tabId="t1" finding={finding(decidedAs('fix-now'))} working={false} />);
    // when
    await pickSeverity('Fix now ▾', 'Low');
    // then
    expect(override).toHaveBeenCalledWith('t1', 'F1', FP, 'low');
  });

  test('clicking the current severity again clears the override', async () => {
    // given
    const { override } = fakeFindings();
    render(<DecisionBox tabId="t1" finding={finding({ severityOverride: 'medium' })} working={false} />);
    const menu = await openMenu('Choose ▾');
    const current = within(menu).getByRole('menuitemradio', { name: 'Medium' });
    const checked = current.getAttribute('aria-checked');
    // when
    await userEvent.click(current);
    // then
    expect(checked).toBe('true');
    expect(override).toHaveBeenCalledWith('t1', 'F1', FP, null);
  });

  test.each([
    { name: 'working', working: true, given: suggesting('fix-now'), reason: 'Claude is working' },
    { name: 'applied', working: false, given: suggesting('fix-now', { applied }), reason: 'Applied' },
  ])('the lock disables the button and shows its reason when $name', ({ working, given, reason }) => {
    // given
    fakeFindings();
    // when
    render(<DecisionBox tabId="t1" finding={given} working={working} />);
    // then
    expect(screen.getByText(reason)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Fix now ▾' })).toBeDisabled();
  });

  test('the button says it opens a menu and whether it is open', async () => {
    // given
    fakeFindings();
    render(<DecisionBox tabId="t1" finding={finding()} working={false} />);
    const button = screen.getByRole('button', { name: 'Choose ▾' });
    const closed = button.getAttribute('aria-expanded');
    // when
    await userEvent.click(button);
    // then
    expect(button).toHaveAttribute('aria-haspopup', 'menu');
    expect(closed).toBe('false');
    expect(button).toHaveAttribute('aria-expanded', 'true');
  });

  test('a choice waiting on IPC shows Saving… and closes the menu', async () => {
    // given
    fakeMaple({ findings: { decide: vi.fn(() => new Promise<void>(() => undefined)) } });
    render(<DecisionBox tabId="t1" finding={suggesting('fix-now')} working={false} />);
    // when
    await pick('Fix now ▾', 'Not real');
    // then
    expect(screen.getByRole('button', { name: 'Saving…' })).toHaveAttribute('aria-busy', 'true');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  test('a severity change waiting on IPC shows Saving…', async () => {
    // given
    fakeMaple({ findings: { override: vi.fn(() => new Promise<void>(() => undefined)) } });
    render(<DecisionBox tabId="t1" finding={suggesting('fix-now')} working={false} />);
    // when
    await pickSeverity('Fix now ▾', 'Low');
    // then
    expect(screen.getByRole('button', { name: 'Saving…' })).toBeDisabled();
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
  ])('a failed choice shows $name', async ({ error, want }) => {
    // given
    fakeMaple({ findings: { decide: vi.fn(() => Promise.reject(new Error(error))) } });
    render(<DecisionBox tabId="t1" finding={suggesting('fix-now')} working={false} />);
    // when
    await pick('Fix now ▾', 'Fix later');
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
    await pick('Choose ▾', 'Fix now');
    await pickSeverity('Choose ▾', 'Low');
    // then
    expect(decide).toHaveBeenCalledWith('t1', 'F1', '', { kind: 'fix-now', reason: null });
    expect(override).toHaveBeenCalledWith('t1', 'F1', '', 'low');
  });

  test('a failed Accept risk keeps the dialog open with the error inside it', async () => {
    // given
    fakeMaple({ findings: { decide: vi.fn(() => Promise.reject(new Error('saving findings: MPL-20.json: EACCES'))) } });
    render(<DecisionBox tabId="t1" finding={finding()} working={false} />);
    await pick('Choose ▾', 'Accept risk');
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
    await pickSeverity('Choose ▾', 'Low');
    // then
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('overriding severity: Claude is working');
    });
  });

  test('Escape closes the menu', async () => {
    // given
    fakeFindings();
    render(<DecisionBox tabId="t1" finding={finding()} working={false} />);
    await openMenu('Choose ▾');
    // when
    await userEvent.keyboard('{Escape}');
    // then
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
