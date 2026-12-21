import { describe, expect, test } from 'vitest';
import { newCardLabels } from './newCardLabels';

describe('newCardLabels', () => {
  test.each([
    { summary: 'Search the vault', want: ['needs-refinement'] },
    { summary: '[TEST] New card from Home', want: ['needs-refinement', 'test-card'] },
    { summary: '  [TEST] padded', want: ['needs-refinement', 'test-card'] },
    { summary: 'Fix the [TEST] parser', want: ['needs-refinement'] },
    { summary: '[test] lower case', want: ['needs-refinement'] },
  ])('labels $summary as $want', ({ summary, want }) => {
    // given
    const typed = summary;
    // when
    const got = newCardLabels(typed);
    // then
    expect(got).toEqual(want);
  });
});
