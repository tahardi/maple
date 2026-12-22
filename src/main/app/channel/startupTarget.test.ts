import { describe, expect, test } from 'vitest';
import { startupTarget } from './startupTarget';
import { vibeTarget } from './channelTargets';

describe('startupTarget', () => {
  test.each([
    { running: 'release', saved: 'vibe', argv: [], present: true, want: 'vibeTarget' },
    { running: 'release', saved: 'vibe', argv: ['--release'], present: true, want: 'null' },
    { running: 'release', saved: 'release', argv: [], present: true, want: 'null' },
    { running: 'vibe', saved: 'vibe', argv: [], present: true, want: 'null' },
    { running: 'release', saved: 'vibe', argv: [], present: false, want: 'null' },
  ] as const)(
    'returns $want for a $running build with saved $saved and argv $argv',
    ({ running, saved, argv, present, want }) => {
      // given
      const exists = (path: string): boolean => path === vibeTarget('~/wts', '/h').execPath && present;
      // when
      const got = startupTarget(running, saved, ['/app/maple', ...argv], '~/wts', '/h', exists);
      // then
      expect(got).toEqual(want === 'vibeTarget' ? vibeTarget('~/wts', '/h') : null);
    },
  );

  test('returns null when the config has no worktrees dir', () => {
    // when
    const got = startupTarget('release', 'vibe', ['/app/maple'], null, '/h', () => true);
    // then
    expect(got).toBeNull();
  });
});
