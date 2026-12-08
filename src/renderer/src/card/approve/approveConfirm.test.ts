import { approveConfirm } from './approveConfirm';

const maple = { label: 'maple PR #1', headSha: 'a'.repeat(40) };
const dotclaude = { label: 'dotclaude PR #2', headSha: 'b'.repeat(40) };
const MERGES = 'Approves and merges maple PR #1 at aaaaaaa.';

describe('approveConfirm', () => {
  test.each([
    { name: 'nothing open', undecided: 0, unviewed: 0, body: MERGES, danger: false },
    { name: 'one undecided', undecided: 1, unviewed: 0, body: `1 finding not decided. ${MERGES}`, danger: true },
    { name: 'two undecided', undecided: 2, unviewed: 0, body: `2 findings not decided. ${MERGES}`, danger: true },
    { name: 'one unviewed', undecided: 0, unviewed: 1, body: `1 changed file not viewed. ${MERGES}`, danger: true },
    { name: 'two unviewed', undecided: 0, unviewed: 2, body: `2 changed files not viewed. ${MERGES}`, danger: true },
    {
      name: 'both',
      undecided: 1,
      unviewed: 2,
      body: `1 finding not decided. 2 changed files not viewed. ${MERGES}`,
      danger: true,
    },
  ])('names the one PR in the title with $name', ({ undecided, unviewed, body, danger }) => {
    // when
    const confirm = approveConfirm({ prs: [maple], undecided, unviewed });
    // then
    expect(confirm).toEqual({ title: 'Approve & merge maple PR #1?', body, danger });
  });

  test('counts several PRs in the title and names each with its commit in the body', () => {
    // when
    const confirm = approveConfirm({ prs: [maple, dotclaude], undecided: 0, unviewed: 1 });
    // then
    expect(confirm).toEqual({
      title: 'Approve & merge 2 PRs?',
      body: '1 changed file not viewed. Approves and merges maple PR #1 at aaaaaaa, dotclaude PR #2 at bbbbbbb.',
      danger: true,
    });
  });
});
