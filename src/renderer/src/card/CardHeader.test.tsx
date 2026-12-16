import type { Card } from '@shared/types/jira/card';
import type { Fetched } from '@shared/types/app/fetched';
import type { PrInfo } from '@shared/types/github/prInfo';
import type { PrSearch } from '@shared/types/github/prSearch';
import type { SessionCost } from '@shared/types/tabs/sessionCost';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CardHeader } from './CardHeader';
import css from './CardHeader.module.css?raw';
import styles from './CardHeader.module.css';

const card: Card = {
  key: 'MPL-20',
  summary: 'File Tree and PR Summary',
  status: 'In Progress',
  points: 3,
  labels: [],
  blockedBy: [],
  epic: null,
  assignee: null,
  descriptionMd: '',
  url: 'https://example.atlassian.net/browse/MPL-20',
};

const pr: PrInfo = {
  number: 33,
  url: 'https://github.com/tahardi/maple/pull/33',
  title: '[MPL-20] File Tree and PR Summary',
  state: 'OPEN',
  deviations: null,
  needsTaylor: null,
  cardImpacts: null,
  body: '',
  headSha: 'a'.repeat(40),
  mergeable: 'MERGEABLE',
  checks: { passed: 0, failed: 0, pending: 0, total: 0, runs: [] },
};

const fetched = (data: PrInfo | null, error: string | null = null): Fetched<PrInfo> => ({
  data,
  error,
  fetchedAt: '2026-10-18T12:00:00.000Z',
});

const base = {
  cardKey: 'MPL-20',
  card: null,
  review: false,
  pr: null,
  branch: null,
  cost: null,
  onOpenCard: vi.fn(),
  search: null,
  ci: null,
  reviewedSha: null,
  reviewUpdated: false,
  onOpenPr: vi.fn(),
  findingsLabel: null,
  findingsNeedYou: false,
  onOpenFindings: vi.fn(),
};

describe('CardHeader', () => {
  test('shows the card title, PR link, and branch', () => {
    // given
    const props = { ...base, card, pr: fetched(pr), branch: 'mpl-20-file-tree' };
    // when
    render(<CardHeader {...props} />);
    // then
    expect(screen.getByRole('button', { name: 'File Tree and PR Summary' })).toBeInTheDocument();
    expect(screen.queryByText('In Progress')).toBeNull();
    expect(screen.getByRole('button', { name: 'maple PR #33' })).toHaveAttribute('title', 'Open PR description');
    const link = screen.getByRole('link', { name: '↗' });
    expect(link).toHaveAttribute('href', pr.url);
    expect(link).toHaveAttribute('title', 'Open on GitHub');
    expect(screen.getByText('mpl-20-file-tree')).toBeInTheDocument();
  });

  test.each([
    { name: 'the project repo', url: pr.url, want: 'maple PR #33' },
    { name: 'another repo', url: 'https://github.com/tahardi/dotclaude/pull/33', want: 'dotclaude PR #33' },
  ])('names the PR button for a PR in $name', ({ url, want }) => {
    // given
    const props = { ...base, pr: fetched({ ...pr, url }) };
    // when
    render(<CardHeader {...props} />);
    // then
    expect(screen.getByRole('button', { name: want })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '↗' })).toHaveAttribute('href', url);
  });

  test('a long branch truncates and shows in full on hover', () => {
    // given
    const branch = 'mpl-20-a-very-long-branch-name-that-would-push-the-other-facts-off-screen';
    const props = { ...base, branch };
    // when
    render(<CardHeader {...props} />);
    // then
    expect(screen.getByText(branch)).toHaveAttribute('title', branch);
    const branchRule = /\.branch \{[^}]*\}/.exec(css)?.[0] ?? '';
    expect(branchRule).toContain('max-width');
    expect(branchRule).toContain('text-overflow: ellipsis');
  });

  test('the title stays bright and truncates as a button and as plain text', () => {
    // given
    const buttonRule = /button\.title \{[^}]*\}/.exec(css)?.[0] ?? '';
    // when
    const titleRule = /\.title \{[^}]*\}/.exec(css)?.[0] ?? '';
    // then
    expect(titleRule).toContain('color: var(--text-strong)');
    expect(titleRule).toContain('text-overflow: ellipsis');
    expect(buttonRule).not.toMatch(/\bcolor:/);
  });

  test('shows only the card key before anything loads', () => {
    // given
    const props = { ...base };
    // when
    const { container } = render(<CardHeader {...props} />);
    // then
    expect(container).toHaveTextContent(/^MPL-20$/);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  test('the card title opens the card description', async () => {
    // given
    const onOpenCard = vi.fn();
    const props = { ...base, card, onOpenCard };
    render(<CardHeader {...props} />);
    const title = screen.getByRole('button', { name: 'File Tree and PR Summary' });
    // when
    await userEvent.click(title);
    // then
    expect(onOpenCard).toHaveBeenCalledOnce();
  });

  test('the title tooltip names the card without its key', () => {
    // given
    const props = { ...base, card };
    // when
    render(<CardHeader {...props} />);
    // then
    expect(screen.getByRole('button', { name: 'File Tree and PR Summary' })).toHaveAttribute(
      'title',
      'File Tree and PR Summary\nClick to open the card description',
    );
  });

  test('the card key is plain text before the card loads', () => {
    // given
    const props = { ...base };
    // when
    render(<CardHeader {...props} />);
    // then
    expect(screen.queryByRole('button')).toBeNull();
  });

  const cost: SessionCost = {
    inputTokens: 1200,
    outputTokens: 34000,
    cacheWriteTokens: 200000,
    cacheReadTokens: 1000000,
    dollars: 3.4,
  };

  test('the cost tooltip breaks the tokens down', () => {
    // given
    const props = { ...base, cost };
    // when
    render(<CardHeader {...props} />);
    // then
    expect(screen.getByText('1.2M tokens · $3.40')).toHaveAttribute(
      'title',
      'Input 1.2K · Output 34K · Cache write 200K · Cache read 1M',
    );
    expect(screen.getByText('1.2M tokens · $3.40').className).toMatch(/cost/);
  });

  test('the cost tooltip stays when dollars are unknown', () => {
    // given
    const unpriced = { ...cost, dollars: null };
    const props = { ...base, cost: unpriced };
    // when
    render(<CardHeader {...props} />);
    // then
    expect(screen.getByText('1.2M tokens')).toHaveAttribute(
      'title',
      'Input 1.2K · Output 34K · Cache write 200K · Cache read 1M',
    );
  });

  test.each([
    { name: 'tokens and dollars', cost, want: '1.2M tokens · $3.40' },
    { name: 'tokens only when dollars are unknown', cost: { ...cost, dollars: null }, want: '1.2M tokens' },
    { name: 'nothing without a cost', cost: null, want: '' },
  ])('shows $name', ({ cost, want }) => {
    // given
    const props = { ...base, cost };
    // when
    const { container } = render(<CardHeader {...props} />);
    // then
    expect(container.textContent).toBe(`MPL-20${want}`);
  });

  test('the PR number opens the PR description', async () => {
    // given
    const onOpenPr = vi.fn();
    render(<CardHeader {...base} pr={fetched(pr)} onOpenPr={onOpenPr} />);
    // when
    await userEvent.click(screen.getByRole('button', { name: 'maple PR #33' }));
    // then
    expect(onOpenPr).toHaveBeenCalledOnce();
  });

  test('shows the submit buttons it is given', () => {
    // given
    const submit = <button>Request changes</button>;
    // when
    render(<CardHeader {...base} cost={cost} submit={submit} />);
    // then
    expect(screen.getByRole('banner').lastElementChild).toContainElement(
      screen.getByRole('button', { name: 'Request changes' }),
    );
  });

  test('shows no Comments button', () => {
    // given
    // when
    render(<CardHeader {...base} pr={fetched(pr)} />);
    // then
    expect(screen.queryByRole('button', { name: /^Comments/ })).not.toBeInTheDocument();
  });

  test('shows the CI badge after the PR number', () => {
    // given
    const ci = <span data-testid="ci">CI</span>;
    // when
    render(<CardHeader {...base} pr={fetched(pr)} ci={ci} />);
    // then
    expect(screen.getByRole('link', { name: '↗' }).nextElementSibling).toBe(screen.getByTestId('ci'));
    expect(screen.getByRole('button', { name: 'maple PR #33' }).nextElementSibling).toBe(
      screen.getByRole('link', { name: '↗' }),
    );
  });

  test.each([
    { name: 'before any data', pr: fetched(null, 'listing PRs: network down'), button: false },
    { name: 'with the last data', pr: fetched(pr, 'listing PRs: network down'), button: true },
  ])('shows GitHub unreachable when the PR fetch fails $name', ({ pr: input, button }) => {
    // given
    const props = { ...base, pr: input, ci: <span data-testid="ci">CI</span> };
    // when
    render(<CardHeader {...props} />);
    // then
    expect(screen.getByText('GitHub unreachable')).toHaveAttribute('data-tone', 'danger');
    expect(screen.queryByRole('link', { name: '↗' })?.getAttribute('href') ?? null).toBe(button ? pr.url : null);
    expect(screen.queryByRole('button', { name: 'maple PR #33' }) !== null).toBe(button);
    expect(screen.queryByTestId('ci') !== null).toBe(button);
  });

  test('names the origin repo with no config advice when the worktree has a GitHub origin', () => {
    // given
    const props = { ...base, pr: fetched(null), search: { repos: ['tahardi/pluckmd'], fromOrigin: true } };
    // when
    render(<CardHeader {...props} />);
    // then
    expect(screen.getByText('No PR in tahardi/pluckmd')).not.toHaveAttribute('title');
    expect(screen.queryByText(/otherRepos/)).toBeNull();
  });

  test('names the searched repos and shows the config advice without a GitHub origin', () => {
    // given
    const search = { repos: ['tahardi/xena', 'tahardi/dotclaude'], fromOrigin: false };
    const props = { ...base, pr: fetched(null), search };
    // when
    render(<CardHeader {...props} />);
    // then
    expect(screen.getByText('No PR in tahardi/xena, tahardi/dotclaude')).toBeInTheDocument();
    expect(
      screen.getByText('Add the repo to otherRepos in config.json, then choose File > Reload config.'),
    ).toBeInTheDocument();
  });

  test.each<{ name: string; pr: Fetched<PrInfo>; search: PrSearch | null }>([
    { name: 'no search', pr: fetched(null), search: null },
    { name: 'no repos searched', pr: fetched(null), search: { repos: [], fromOrigin: false } },
    {
      name: 'not fetched yet',
      pr: { data: null, error: null, fetchedAt: null },
      search: { repos: ['tahardi/xena'], fromOrigin: false },
    },
    { name: 'fetch error', pr: fetched(null, 'boom'), search: { repos: ['tahardi/xena'], fromOrigin: false } },
  ])('shows no hint when $name', ({ pr: input, search }) => {
    // given
    const props = { ...base, pr: input, search };
    // when
    render(<CardHeader {...props} />);
    // then
    expect(screen.queryByText(/No PR in/)).toBeNull();
    expect(screen.queryByText(/otherRepos/)).toBeNull();
  });

  test.each<{ name: string; updated: boolean; state: PrInfo['state']; want: string; tone: string | null }>([
    { name: 'the review did not reload', updated: false, state: 'OPEN', want: 'ddddddd', tone: null },
    { name: 'the review reloaded itself', updated: true, state: 'OPEN', want: 'Updated to ddddddd', tone: 'warning' },
    { name: 'a merged PR reloaded', updated: true, state: 'MERGED', want: 'ddddddd', tone: null },
  ])('shows $want after the CI badge when $name', ({ updated, state, want, tone }) => {
    // given
    const props = {
      ...base,
      pr: fetched({ ...pr, state }),
      ci: <span data-testid="ci">CI</span>,
      reviewedSha: 'd'.repeat(40),
      reviewUpdated: updated,
    };
    // when
    render(<CardHeader {...props} />);
    // then
    const note = screen.getByText(want);
    expect(note.getAttribute('data-tone')).toBe(tone);
    expect(screen.getByTestId('ci').nextElementSibling).toBe(note);
  });

  test('shows no reviewed commit without a loaded review', () => {
    // given
    const props = { ...base, pr: fetched(pr) };
    // when
    render(<CardHeader {...props} />);
    // then
    expect(screen.queryByText(/ddddddd|Updated to/)).toBeNull();
  });

  test('the findings button comes right after the CI badge', () => {
    // given
    const ci = <span data-testid="ci">CI</span>;
    const props = { ...base, card, pr: fetched(pr), ci, findingsLabel: 'Findings (2)' };
    // when
    render(<CardHeader {...props} />);
    // then
    expect(screen.getByTestId('ci').nextElementSibling).toBe(screen.getByRole('button', { name: 'Findings (2)' }));
  });

  test('the findings button shows without a PR', () => {
    // given
    const props = { ...base, card, pr: null, findingsLabel: 'Findings (1)' };
    // when
    render(<CardHeader {...props} />);
    // then
    expect(screen.getByRole('button', { name: 'Findings (1)' })).toBeInTheDocument();
  });

  test.each([{ needYou: true }, { needYou: false }])(
    'the findings button with findingsNeedYou $needYou has the warning class $needYou',
    ({ needYou }) => {
      // given
      const props = { ...base, card, findingsLabel: 'Findings (2)', findingsNeedYou: needYou };
      // when
      render(<CardHeader {...props} />);
      // then
      const button = screen.getByRole('button', { name: 'Findings (2)' });
      expect(button.classList.contains(styles.needsYou)).toBe(needYou);
    },
  );

  test('shows a Review badge on a review tab', () => {
    // given
    const props = { ...base, card, review: true };
    // when
    render(<CardHeader {...props} />);
    // then
    expect(screen.getByText('Review')).toHaveAttribute('data-tone', 'info');
  });

  test('shows no Review badge on a plain card tab', () => {
    // given
    const props = { ...base, card };
    // when
    render(<CardHeader {...props} />);
    // then
    expect(screen.queryByText('Review')).not.toBeInTheDocument();
  });
});
