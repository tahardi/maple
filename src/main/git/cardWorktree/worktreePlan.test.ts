import { describe, expect, test } from 'vitest';
import { worktreePlan } from './worktreePlan';

const home = '/home/u';
const worktreesDir = '/home/u/code/wts';
const line = 'git -C ~/code/maple worktree add ~/code/wts/maple-mpl-7-thing -b mpl-7-thing --no-track origin/main';

describe('worktreePlan', () => {
  test('reads the repo, path, and branch from the Workflow command', () => {
    // given
    const description = `**Workflow:**\n\n1. \`${line}\`\n2. Work only inside that worktree.`;
    // when
    const plan = worktreePlan(description, home, worktreesDir, 'MPL-7');
    // then
    expect(plan).toEqual({
      repo: '/home/u/code/maple',
      path: '/home/u/code/wts/maple-mpl-7-thing',
      branch: 'mpl-7-thing',
    });
  });

  test('reads absolute paths as they are', () => {
    // given
    const description = `\`${line.replaceAll('~/', '/home/u/')}\``;
    // when
    const plan = worktreePlan(description, home, worktreesDir, 'MPL-7');
    // then
    expect(plan).toEqual({
      repo: '/home/u/code/maple',
      path: '/home/u/code/wts/maple-mpl-7-thing',
      branch: 'mpl-7-thing',
    });
  });

  test.each([
    { name: 'no command', text: 'Just words.' },
    { name: 'a repo outside the code folder', text: line.replaceAll('~/code/maple', '/tmp/evil') },
    { name: 'a repo nested deeper', text: line.replaceAll('~/code/maple', '~/code/a/maple') },
    { name: 'a repo in the worktrees folder', text: line.replaceAll('~/code/maple', '~/code/wts/evil') },
    {
      name: 'the worktrees folder as the repo',
      text: line.replace('-C ~/code/maple', '-C ~/code/wts').replace('wts/maple-', 'wts/wts-'),
    },
    { name: 'a path named for another repo', text: line.replace('-C ~/code/maple', '-C ~/code/dotclaude') },
    { name: 'a repo with dot segments', text: line.replaceAll('~/code/maple', '~/code/../maple') },
    {
      name: 'a path outside the worktrees folder',
      text: line.replace('~/code/wts/maple-mpl-7-thing', '~/code/maple-mpl-7-thing'),
    },
    {
      name: 'a path nested deeper',
      text: line.replace('~/code/wts/maple-mpl-7-thing', '~/code/wts/x/maple-mpl-7-thing'),
    },
    { name: 'a path for another card', text: line.replace('wts/maple-mpl-7-thing', 'wts/maple-mpl-8-thing') },
    { name: 'a path with dot segments', text: line.replace('wts/maple-mpl-7-thing', 'wts/../maple-mpl-7-thing') },
    { name: 'a branch starting with a dash', text: line.replace('-b mpl-7-thing', '-b -mpl-7-thing') },
    { name: 'a branch with two dots', text: line.replace('-b mpl-7-thing', '-b mpl-7..thing') },
    { name: 'a branch with odd characters', text: line.replace('-b mpl-7-thing', '-b mpl-7-$(x)') },
  ])('gives no plan for $name', ({ text }) => {
    // given
    const description = `\`${text}\``;
    // when
    const plan = worktreePlan(description, home, worktreesDir, 'MPL-7');
    // then
    expect(plan).toBeNull();
  });
});
