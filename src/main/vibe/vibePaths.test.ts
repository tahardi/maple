import { describe, expect, test } from 'vitest';
import { vibePaths } from './vibePaths';

describe('vibePaths', () => {
  test.each([
    ['/home/dev/Documents/code/wts', '/home/dev', '/home/dev/Documents/code'],
    ['~/code/wts', '/home/u', '/home/u/code'],
  ])('maps %s to the vibe repos and worktrees', (worktreesDir, home, code) => {
    // given
    const wts = `${code}/wts`;
    // when
    const paths = vibePaths(worktreesDir, home);
    // then
    expect(paths).toEqual({
      cwd: `${code}/maple`,
      plans: [
        { repo: `${code}/maple`, path: `${wts}/maple-vibe-work`, branch: 'vibe' },
        { repo: `${code}/dotclaude`, path: `${wts}/dotclaude-vibe`, branch: 'vibe' },
      ],
    });
  });

  test('gives each Vibe session its own worktrees on its own branch', () => {
    // given
    const sessionId = '0b8f8f7e-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
    // when
    const { plans } = vibePaths('/home/dev/Documents/code/wts', '/home/dev', sessionId);
    // then
    expect(plans).toEqual([
      {
        repo: '/home/dev/Documents/code/maple',
        path: '/home/dev/Documents/code/wts/maple-vibe-0b8f8f7e',
        branch: 'vibe-0b8f8f7e',
      },
      {
        repo: '/home/dev/Documents/code/dotclaude',
        path: '/home/dev/Documents/code/wts/dotclaude-vibe-0b8f8f7e',
        branch: 'vibe-0b8f8f7e',
      },
    ]);
  });

  test('keeps the Vibe session worktree apart from the make vibe build worktree', () => {
    // given
    const buildWorktree = '/home/dev/Documents/code/wts/maple-vibe';
    // when
    const { plans } = vibePaths('/home/dev/Documents/code/wts', '/home/dev');
    // then
    expect(plans.map((plan) => plan.path)).not.toContain(buildWorktree);
  });
});
