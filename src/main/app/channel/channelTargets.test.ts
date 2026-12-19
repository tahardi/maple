import { describe, expect, test } from 'vitest';
import { betaTarget, betaWorktree, releaseTarget } from './channelTargets';

describe('releaseTarget', () => {
  test('launches the installed app in the home dir', () => {
    // when
    const got = releaseTarget('/h');
    // then
    expect(got).toEqual({ execPath: '/h/.local/share/maple/app/maple', args: ['--ozone-platform=x11'] });
  });
});

describe('betaWorktree', () => {
  test.each([
    { worktreesDir: '~/Documents/code/wts', want: '/h/Documents/code/wts/maple-beta' },
    { worktreesDir: '/srv/wts', want: '/srv/wts/maple-beta' },
  ])('puts maple-beta in $worktreesDir', ({ worktreesDir, want }) => {
    // when
    const got = betaWorktree(worktreesDir, '/h');
    // then
    expect(got).toBe(want);
  });
});

describe('betaTarget', () => {
  test('launches electron from the beta worktree', () => {
    // when
    const got = betaTarget('~/Documents/code/wts', '/h');
    // then
    expect(got).toEqual({
      execPath: '/h/Documents/code/wts/maple-beta/node_modules/electron/dist/electron',
      args: ['/h/Documents/code/wts/maple-beta', '--ozone-platform=x11'],
    });
  });
});
