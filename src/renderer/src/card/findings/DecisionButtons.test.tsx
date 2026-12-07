import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DecisionInput } from '@shared/types/findings/decisionInput';
import type { Recommendation } from '@shared/types/findings/recommendation';
import type { Severity } from '@shared/types/findings/severity';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import type { Finding } from '@shared/types/findings/finding';
import { finding as fixture } from '@renderer/testing/findingsFixture';
import { DecisionButtons } from './DecisionButtons';

const FP = 'f'.repeat(64);

function finding(overrides: Partial<Finding> = {}): Finding {
  return fixture({ fingerprint: FP, ...overrides });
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

const applied = { at: '2026-11-12T12:30:00.000Z', commit: 'abc1234', cardKey: null };

describe('DecisionButtons', () => {
  test.each<{ label: string; decision: DecisionInput }>([
    { label: 'Fix now', decision: { kind: 'fix-now', reason: null } },
    { label: 'Fix later', decision: { kind: 'fix-later', reason: null } },
    { label: 'Not real', decision: { kind: 'not-real', reason: null } },
    { label: 'Accept risk', decision: { kind: 'accept-risk', reason: 'Only Taylor runs it' } },
  ])('$label calls decide', async ({ label, decision }) => {
    // given
    const { decide } = fakeFindings();
    render(<DecisionButtons tabId="t1" finding={finding()} working={false} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: label }));
    if (decision.kind === 'accept-risk') {
      const dialog = screen.getByRole('dialog', { name: 'Accept risk' });
      await userEvent.type(within(dialog).getByRole('textbox', { name: 'Reason' }), 'Only Taylor runs it');
      await userEvent.click(within(dialog).getByRole('button', { name: 'Accept risk' }));
    }
    // then
    expect(decide).toHaveBeenCalledWith('t1', 'F1', FP, decision);
  });

  test.each<{ decision: Recommendation['decision'] | null; want: string; value: string }>([
    { decision: 'accept-risk', want: "Claude's reason", value: 'Only Taylor can reach this.' },
    { decision: 'fix-now', want: 'an empty box', value: '' },
    { decision: null, want: 'an empty box', value: '' },
  ])('Accept risk opens with $want when Claude recommended $decision', async ({ decision, value }) => {
    // given
    fakeFindings();
    const given =
      decision === null ? finding() : finding({ recommend: { decision, why: 'Only Taylor can reach this.' } });
    render(<DecisionButtons tabId="t1" finding={given} working={false} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Accept risk' }));
    // then
    const dialog = screen.getByRole('dialog', { name: 'Accept risk' });
    expect(within(dialog).getByRole('textbox', { name: 'Reason' })).toHaveValue(value);
  });

  test("confirming the prefilled box saves Claude's reason", async () => {
    // given
    const { decide } = fakeFindings();
    const given = finding({ recommend: { decision: 'accept-risk', why: 'Only Taylor can reach this.' } });
    render(<DecisionButtons tabId="t1" finding={given} working={false} />);
    await userEvent.click(screen.getByRole('button', { name: 'Accept risk' }));
    const dialog = screen.getByRole('dialog', { name: 'Accept risk' });
    // when
    await userEvent.click(within(dialog).getByRole('button', { name: 'Accept risk' }));
    // then
    expect(decide).toHaveBeenCalledWith('t1', 'F1', FP, { kind: 'accept-risk', reason: 'Only Taylor can reach this.' });
  });

  test('draws no decision as primary', () => {
    // given
    fakeFindings();
    // when
    render(<DecisionButtons tabId="t1" finding={finding()} working={false} />);
    // then
    const drawn = screen.getAllByRole('button').filter((b) => b.getAttribute('data-variant') === 'primary');
    expect(drawn).toEqual([]);
  });

  test('clicking the chosen decision clears it', async () => {
    // given
    const { decide } = fakeFindings();
    const decided = finding({ decision: { kind: 'fix-later', reason: null, decidedAt: '2026-11-12T12:00:00.000Z' } });
    render(<DecisionButtons tabId="t1" finding={decided} working={false} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Fix later' }));
    // then
    expect(decide).toHaveBeenCalledWith('t1', 'F1', FP, null);
  });

  test('shows the chosen decision as pressed with its reason', () => {
    // given
    fakeFindings();
    const decision = { kind: 'accept-risk' as const, reason: 'Only Taylor runs it', decidedAt: '2026-11-12T12:00:00Z' };
    // when
    render(<DecisionButtons tabId="t1" finding={finding({ decision })} working={false} />);
    // then
    expect(screen.getByRole('button', { name: 'Accept risk' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: 'Fix now' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByText('Reason: Only Taylor runs it')).toBeInTheDocument();
  });

  test.each([
    { name: 'working', props: { working: true }, given: finding(), reason: 'Claude is working' },
    { name: 'applied', props: { working: false }, given: finding({ applied }), reason: 'Applied' },
  ])('disables every control and shows the reason when $name', ({ props, given, reason }) => {
    // given
    fakeFindings();
    // when
    render(<DecisionButtons tabId="t1" finding={given} {...props} />);
    // then
    expect(screen.getByText(reason)).toBeInTheDocument();
    for (const label of ['Fix now', 'Fix later', 'Accept risk', 'Not real']) {
      expect(screen.getByRole('button', { name: label })).toBeDisabled();
    }
    expect(screen.getByRole('combobox', { name: 'Severity' })).toBeDisabled();
  });

  test.each<{ option: string; severity: Severity | null }>([
    { option: 'low', severity: 'low' },
    { option: 'As reported (high)', severity: null },
  ])('choosing $option calls override', async ({ option, severity }) => {
    // given
    const { override } = fakeFindings();
    render(<DecisionButtons tabId="t1" finding={finding({ severityOverride: 'medium' })} working={false} />);
    // when
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Severity' }), option);
    // then
    expect(override).toHaveBeenCalledWith('t1', 'F1', FP, severity);
  });

  test('a decision waiting on IPC shows busy and blocks the others', async () => {
    // given
    fakeMaple({ findings: { decide: vi.fn(() => new Promise<void>(() => undefined)) } });
    render(<DecisionButtons tabId="t1" finding={finding()} working={false} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Fix now' }));
    // then
    expect(screen.getByRole('button', { name: 'Saving…' })).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: 'Not real' })).toBeDisabled();
  });

  test('a failed decision shows its error', async () => {
    // given
    const error = "Error invoking remote method 'findings:decide': Error: deciding finding: Claude is working";
    fakeMaple({ findings: { decide: vi.fn(() => Promise.reject(new Error(error))) } });
    render(<DecisionButtons tabId="t1" finding={finding()} working={false} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Fix now' }));
    // then
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('deciding finding: Claude is working');
    });
  });

  test('a finding with no fingerprint sends an empty one', async () => {
    // given
    const { decide, override } = fakeFindings();
    render(<DecisionButtons tabId="t1" finding={fixture()} working={false} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Fix now' }));
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Severity' }), 'low');
    // then
    expect(decide).toHaveBeenCalledWith('t1', 'F1', '', { kind: 'fix-now', reason: null });
    expect(override).toHaveBeenCalledWith('t1', 'F1', '', 'low');
  });

  test('a decision on a changed finding shows the refusal', async () => {
    // given
    const error =
      "Error invoking remote method 'findings:decide': Error: deciding finding: F1 changed since you opened it";
    fakeMaple({ findings: { decide: vi.fn(() => Promise.reject(new Error(error))) } });
    render(<DecisionButtons tabId="t1" finding={finding()} working={false} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Fix now' }));
    // then
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('deciding finding: F1 changed since you opened it');
    });
  });

  test('a failed Accept risk keeps the dialog open with the error inside it', async () => {
    // given
    fakeMaple({ findings: { decide: vi.fn(() => Promise.reject(new Error('saving findings: MPL-20.json: EACCES'))) } });
    render(<DecisionButtons tabId="t1" finding={finding()} working={false} />);
    await userEvent.click(screen.getByRole('button', { name: 'Accept risk' }));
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

  test('clicking a pressed Accept risk clears it without opening the dialog', async () => {
    // given
    const { decide } = fakeFindings();
    const decision = { kind: 'accept-risk' as const, reason: 'Local only', decidedAt: '2026-11-12T12:00:00Z' };
    render(<DecisionButtons tabId="t1" finding={finding({ decision })} working={false} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'Accept risk' }));
    // then
    expect(decide).toHaveBeenCalledWith('t1', 'F1', FP, null);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  test('a failed severity change shows its error', async () => {
    // given
    fakeMaple({
      findings: { override: vi.fn(() => Promise.reject(new Error('overriding severity: Claude is working'))) },
    });
    render(<DecisionButtons tabId="t1" finding={finding()} working={false} />);
    // when
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Severity' }), 'low');
    // then
    await waitFor(() => {
      expect(screen.getByRole('alert')).toHaveTextContent('overriding severity: Claude is working');
    });
  });

  test('a severity change waiting on IPC disables the decision buttons', async () => {
    // given
    fakeMaple({ findings: { override: vi.fn(() => new Promise<void>(() => undefined)) } });
    render(<DecisionButtons tabId="t1" finding={finding()} working={false} />);
    // when
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Severity' }), 'low');
    // then
    for (const label of ['Fix now', 'Fix later', 'Accept risk', 'Not real']) {
      expect(screen.getByRole('button', { name: label })).toBeDisabled();
    }
  });
});
