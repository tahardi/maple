import { describe, expect, test } from 'vitest';
import { betaTarget, releaseTarget } from './channelTargets';

describe('releaseTarget', () => {
  test('launches the installed app in the home dir', () => {
    // when
    const got = releaseTarget('/h');
    // then
    expect(got).toEqual({ execPath: '/h/.local/share/maple/app/maple', args: ['--ozone-platform=x11'] });
  });
});

describe('betaTarget', () => {
  test('launches electron from the beta worktree', () => {
    // when
    const got = betaTarget('/h');
    // then
    expect(got).toEqual({
      execPath: '/h/Documents/code/wts/maple-beta/node_modules/electron/dist/electron',
      args: ['/h/Documents/code/wts/maple-beta', '--ozone-platform=x11'],
    });
  });
});
