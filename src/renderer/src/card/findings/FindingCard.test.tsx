import { render, screen, within } from '@testing-library/react';
import type { Finding } from '@shared/types/findings/finding';
import { useMaple } from '@renderer/store';
import { FAKE_CONFIG, fakeMaple } from '@renderer/testing/fakeMaple';
import { finding, glance } from '@renderer/testing/findingsFixture';
import { FindingCard } from './FindingCard';

function show(given: Finding) {
  return render(<FindingCard tabId="t1" finding={given} working={false} lessons={[]} onCollapse={vi.fn()} />);
}

const path = [
  { actor: 'a stranger', step: 'Names a branch with a shell command in it.', zone: 'GitHub' },
  { actor: 'Maple', step: 'Pastes the name into a command.', zone: 'Maple app' },
  { actor: 'the shell', step: 'Reads the token.', zone: 'Maple app' },
];

describe('FindingCard', () => {
  beforeEach(() => {
    useMaple.setState(useMaple.getInitialState(), true);
    fakeMaple();
  });

  test.each([
    { name: 'the headline', given: finding(glance), want: glance.headline },
    { name: 'the title when there is none', given: finding(), want: 'Branch name reaches a shell' },
  ])('leads with $name', ({ given, want }) => {
    // given
    // when
    show(given);
    // then
    expect(screen.getByRole('heading', { level: 3 })).toHaveTextContent(want);
  });

  test.each([
    { name: 'both', given: finding(glance), want: 'Possible · Small fix' },
    { name: 'only fix size', given: finding({ fixSize: 'large' }), want: 'Large fix' },
    { name: 'only likelihood', given: finding({ likelihood: 'unlikely' }), want: 'Unlikely' },
    { name: 'neither', given: finding(), want: null },
  ])('shows likelihood and fix size in the meta line: $name', ({ given, want }) => {
    // given
    // when
    const { container } = show(given);
    // then
    expect(container.querySelector('[data-part="meta"]')?.textContent ?? null).toBe(want);
  });

  test('shows the severity badge', () => {
    // given
    // when
    show(finding({ severity: 'medium' }));
    // then
    expect(screen.getByText('medium', { selector: 'span' })).toHaveAttribute('data-tone', 'warning');
  });

  test('shows the four sections open in order', () => {
    // given
    // when
    const { container } = show(finding({ visual: { path } }));
    // then
    const headings = screen.getAllByRole('heading', { level: 4 }).map((h) => h.textContent);
    expect(headings).toEqual(["What's wrong", 'What could happen', 'What makes it possible', 'How to fix it']);
    for (const text of [
      'A branch name is put into a shell command.',
      'They could read the Jira token.',
      'Someone who names a branch can run commands.',
      'Pass arguments as an array.',
    ]) {
      expect(screen.getByText(text)).toBeVisible();
    }
    expect(screen.queryByText('Full write-up')).not.toBeInTheDocument();
    const story = container.querySelector('details');
    const impact = screen.getByText('They could read the Jira token.');
    const how = screen.getByText('Someone who names a branch can run commands.');
    expect(impact.compareDocumentPosition(story as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(how.compareDocumentPosition(story as Node) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
  });

  test('folds the attack story with its step count', () => {
    // given
    // when
    const { container } = show(finding({ visual: { path, fixStopsAfter: 2 } }));
    // then
    const details = container.querySelector('details');
    expect(details).not.toHaveAttribute('open');
    const folded = within(details as HTMLElement);
    expect(folded.getByText('Show how it would happen (3 steps)', { selector: 'summary' })).toBeInTheDocument();
    expect(folded.getByText('Reads the token.')).toBeInTheDocument();
    expect(folded.getByText('The fix stops it here.')).toBeInTheDocument();
  });

  test('shows no attack story without a path', () => {
    // given
    // when
    const { container } = show(finding({ visual: { reach: { now: ['Run commands.'], afterFix: [] } } }));
    // then
    expect(container.querySelector('details')).toBeNull();
    expect(screen.queryByText(/Show how it would happen/)).not.toBeInTheDocument();
  });

  test('no longer shows chips, where, or what an attacker can do', () => {
    // given
    // when
    show(finding({ ...glance, visual: { path, reach: { now: ['Run any command.'], afterFix: [] } } }));
    // then
    expect(screen.queryByText('could run attacker code')).not.toBeInTheDocument();
    expect(screen.queryByText('src/main/x.ts:42')).not.toBeInTheDocument();
    expect(screen.queryByText(glance.attacker)).not.toBeInTheDocument();
    expect(screen.queryByText('What an attacker can do')).not.toBeInTheDocument();
    expect(screen.queryByText('Run any command.')).not.toBeInTheDocument();
  });

  test('puts the Learn link on its own line below the decision', () => {
    // given
    useMaple.setState({
      config: { ...FAKE_CONFIG, data: FAKE_CONFIG.data && { ...FAKE_CONFIG.data, vaultDir: '/vault' } },
    });
    // when
    show(finding(glance));
    // then
    const agree = screen.getByRole('button', { name: 'Agree: Fix now' });
    const learn = screen.getByRole('button', { name: 'Learn about this kind of problem' });
    expect(agree.compareDocumentPosition(learn) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(agree.closest('[data-part="decide"]')).not.toContainElement(learn);
  });
});
