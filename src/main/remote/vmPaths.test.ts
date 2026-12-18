import { describe, expect, test } from 'vitest';
import { vmHooksFile, vmReviewsDir, vmTmuxConf } from './vmPaths';

describe('vmPaths', () => {
  test.each([
    { name: 'the tmux conf', got: vmTmuxConf('/home/dev'), want: '/home/dev/.xena/maple-tmux.conf' },
    { name: 'the review drafts dir', got: vmReviewsDir('/home/dev'), want: '/home/dev/.local/state/maple/reviews' },
    { name: 'the hooks file', got: vmHooksFile('/home/dev'), want: '/home/dev/.xena/hooks.jsonl' },
  ])('$name', ({ got, want }) => {
    // then
    expect(got).toBe(want);
  });
});
