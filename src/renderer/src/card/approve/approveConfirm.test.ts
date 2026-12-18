import { approveConfirm } from './approveConfirm';

const maple = { label: 'maple PR #1', headSha: 'a'.repeat(40) };
const dotclaude = { label: 'dotclaude PR #2', headSha: 'b'.repeat(40) };
const MERGES = 'Approves and merges maple PR #1 at aaaaaaa.';

describe('approveConfirm', () => {
  test.each([
    { name: 'nothing open', unviewed: 0, body: MERGES, danger: false },
    { name: 'one unviewed', unviewed: 1, body: `1 changed file not viewed. ${MERGES}`, danger: true },
    { name: 'two unviewed', unviewed: 2, body: `2 changed files not viewed. ${MERGES}`, danger: true },
  ])('names the one PR in the title with $name', ({ unviewed, body, danger }) => {
    // when
    const confirm = approveConfirm({ prs: [maple], unviewed });
    // then
    expect(confirm).toEqual({ title: 'Approve & merge maple PR #1?', body, danger });
  });

  test('counts several PRs in the title and names each with its commit in the body', () => {
    // when
    const confirm = approveConfirm({ prs: [maple, dotclaude], unviewed: 1 });
    // then
    expect(confirm).toEqual({
      title: 'Approve & merge 2 PRs?',
      body: '1 changed file not viewed. Approves and merges maple PR #1 at aaaaaaa, dotclaude PR #2 at bbbbbbb.',
      danger: true,
    });
  });
});
