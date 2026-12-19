import { describe, expect, test } from 'vitest';
import { betaPaths } from './betaPaths';

describe('betaPaths', () => {
  test.each([
    ['/home/dev/Documents/code/wts', '/home/dev', '/home/dev/Documents/code'],
    ['~/code/wts', '/home/u', '/home/u/code'],
  ])('maps %s to the beta repos and worktrees', (worktreesDir, home, code) => {
    // given
    const wts = `${code}/wts`;
    // when
    const paths = betaPaths(worktreesDir, home);
    // then
    expect(paths).toEqual({
      cwd: `${code}/maple`,
      plans: [
        { repo: `${code}/maple`, path: `${wts}/maple-beta-work`, branch: 'beta' },
        { repo: `${code}/dotclaude`, path: `${wts}/dotclaude-beta`, branch: 'beta' },
      ],
    });
  });

  test('gives each Beta session its own worktrees on its own branch', () => {
    // given
    const sessionId = '0b8f8f7e-1c2d-4e5f-8a9b-0c1d2e3f4a5b';
    // when
    const { plans } = betaPaths('/home/dev/Documents/code/wts', '/home/dev', sessionId);
    // then
    expect(plans).toEqual([
      {
        repo: '/home/dev/Documents/code/maple',
        path: '/home/dev/Documents/code/wts/maple-beta-0b8f8f7e',
        branch: 'beta-0b8f8f7e',
      },
      {
        repo: '/home/dev/Documents/code/dotclaude',
        path: '/home/dev/Documents/code/wts/dotclaude-beta-0b8f8f7e',
        branch: 'beta-0b8f8f7e',
      },
    ]);
  });

  test('keeps the Beta session worktree apart from the make beta build worktree', () => {
    // given
    const buildWorktree = '/home/dev/Documents/code/wts/maple-beta';
    // when
    const { plans } = betaPaths('/home/dev/Documents/code/wts', '/home/dev');
    // then
    expect(plans.map((plan) => plan.path)).not.toContain(buildWorktree);
  });
});
