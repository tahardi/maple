import { describe, expect, test } from 'vitest';
import { worktreePlans } from './worktreePlan';

const home = '/home/u';
const worktreesDir = '/home/u/code/wts';
const line = 'git -C ~/code/maple worktree add ~/code/wts/maple-mpl-7-thing -b mpl-7-thing --no-track origin/main';
const dotclaudeLine = line.replaceAll('maple', 'dotclaude');
const maple = { repo: '/home/u/code/maple', path: '/home/u/code/wts/maple-mpl-7-thing', branch: 'mpl-7-thing' };
const dotclaude = {
  repo: '/home/u/code/dotclaude',
  path: '/home/u/code/wts/dotclaude-mpl-7-thing',
  branch: 'mpl-7-thing',
};

describe('worktreePlans', () => {
  test('reads the repo, path, and branch from the Workflow command', () => {
    // given
    const description = `**Workflow:**\n\n1. \`${line}\`\n2. Work only inside that worktree.`;
    // when
    const plans = worktreePlans(description, home, worktreesDir, 'MPL-7');
    // then
    expect(plans).toEqual([maple]);
  });

  test('reads absolute paths as they are', () => {
    // given
    const description = `\`${line.replaceAll('~/', '/home/u/')}\``;
    // when
    const plans = worktreePlans(description, home, worktreesDir, 'MPL-7');
    // then
    expect(plans).toEqual([maple]);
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
    const plans = worktreePlans(description, home, worktreesDir, 'MPL-7');
    // then
    expect(plans).toEqual([]);
  });

  test('reads every Workflow command in order', () => {
    // given
    const description = `1. \`${dotclaudeLine}\`\n2. \`${line}\``;
    // when
    const plans = worktreePlans(description, home, worktreesDir, 'MPL-7');
    // then
    expect(plans).toEqual([dotclaude, maple]);
  });

  test('skips an invalid command and keeps the valid ones', () => {
    // given
    const invalid = line.replace('~/code/wts/maple-mpl-7-thing', '/tmp/maple-mpl-7-thing');
    const description = `\`${dotclaudeLine}\`\n\`${invalid}\`\n\`${line}\``;
    // when
    const plans = worktreePlans(description, home, worktreesDir, 'MPL-7');
    // then
    expect(plans).toEqual([dotclaude, maple]);
  });

  test('drops a repeat of the same path', () => {
    // given
    const description = `\`${line}\`\n\`${line}\``;
    // when
    const plans = worktreePlans(description, home, worktreesDir, 'MPL-7');
    // then
    expect(plans).toEqual([maple]);
  });
});
