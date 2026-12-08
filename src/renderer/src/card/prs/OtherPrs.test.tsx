import type { PrInfo } from '@shared/types/github/prInfo';
import { render, screen } from '@testing-library/react';
import { OtherPrs } from './OtherPrs';

function pr(repo: string, number: number, state: PrInfo['state'] = 'OPEN'): PrInfo {
  return {
    number,
    url: `https://github.com/${repo}/pull/${String(number)}`,
    title: `PR ${String(number)}`,
    state,
    deviations: null,
    needsTaylor: null,
    cardImpacts: null,
    body: '',
    headSha: 'a'.repeat(40),
    mergeable: 'MERGEABLE',
    checks: { passed: 2, failed: 0, pending: 0, total: 2, runs: [] },
  };
}

const maple = pr('tahardi/maple', 204);
const dotclaude = pr('tahardi/dotclaude', 29);

describe('OtherPrs', () => {
  test('lists every PR but the shown one with its repo and number', () => {
    // given
    const prs = [maple, dotclaude];
    // when
    render(<OtherPrs prs={prs} shownUrl={maple.url} />);
    // then
    expect(screen.getByText('dotclaude PR #29')).toBeInTheDocument();
    expect(screen.queryByText('maple PR #204')).toBeNull();
  });

  test('links each PR to GitHub', () => {
    // given
    const prs = [maple, dotclaude];
    // when
    render(<OtherPrs prs={prs} shownUrl={null} />);
    // then
    expect(screen.getByRole('link', { name: 'maple PR #204' })).toHaveAttribute('href', maple.url);
    expect(screen.getByRole('link', { name: 'dotclaude PR #29' })).toHaveAttribute('href', dotclaude.url);
  });

  test.each<{ state: PrInfo['state']; label: string }>([
    { state: 'OPEN', label: 'Open' },
    { state: 'MERGED', label: 'Merged' },
    { state: 'CLOSED', label: 'Closed' },
  ])('shows $state as $label', ({ state, label }) => {
    // given
    const prs = [pr('tahardi/dotclaude', 29, state)];
    // when
    render(<OtherPrs prs={prs} shownUrl={null} />);
    // then
    expect(screen.getByText(label)).toBeInTheDocument();
  });

  test.each<{ state: PrInfo['state']; ci: boolean }>([
    { state: 'OPEN', ci: true },
    { state: 'MERGED', ci: false },
    { state: 'CLOSED', ci: false },
  ])('shows CI only for an open PR ($state)', ({ state, ci }) => {
    // given
    const prs = [pr('tahardi/dotclaude', 29, state)];
    // when
    render(<OtherPrs prs={prs} shownUrl={null} />);
    // then
    expect(screen.queryByTitle('Show CI checks') !== null).toBe(ci);
  });

  test('shows nothing when the card has one PR', () => {
    // given
    const prs = [maple];
    // when
    const { container } = render(<OtherPrs prs={prs} shownUrl={maple.url} />);
    // then
    expect(container).toBeEmptyDOMElement();
  });
});
