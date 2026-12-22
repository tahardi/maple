import { describe, expect, test } from 'vitest';
import { vibeTarget, vibeWorktree, releaseTarget } from './channelTargets';

describe('releaseTarget', () => {
  test('launches the installed app in the home dir', () => {
    // when
    const got = releaseTarget('/h');
    // then
    expect(got).toEqual({ execPath: '/h/.local/share/maple/app/maple', args: ['--ozone-platform=x11'] });
  });
});

describe('vibeWorktree', () => {
  test.each([
    { worktreesDir: '~/Documents/code/wts', want: '/h/Documents/code/wts/maple-vibe' },
    { worktreesDir: '/srv/wts', want: '/srv/wts/maple-vibe' },
  ])('puts maple-vibe in $worktreesDir', ({ worktreesDir, want }) => {
    // when
    const got = vibeWorktree(worktreesDir, '/h');
    // then
    expect(got).toBe(want);
  });
});

describe('vibeTarget', () => {
  test('launches electron from the vibe worktree', () => {
    // when
    const got = vibeTarget('~/Documents/code/wts', '/h');
    // then
    expect(got).toEqual({
      execPath: '/h/Documents/code/wts/maple-vibe/node_modules/electron/dist/electron',
      args: ['/h/Documents/code/wts/maple-vibe', '--ozone-platform=x11'],
    });
  });
});
