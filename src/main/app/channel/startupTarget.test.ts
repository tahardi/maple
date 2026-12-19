import { describe, expect, test } from 'vitest';
import { startupTarget } from './startupTarget';
import { betaTarget } from './channelTargets';

describe('startupTarget', () => {
  test.each([
    { running: 'release', saved: 'beta', argv: [], present: true, want: 'betaTarget' },
    { running: 'release', saved: 'beta', argv: ['--release'], present: true, want: 'null' },
    { running: 'release', saved: 'release', argv: [], present: true, want: 'null' },
    { running: 'beta', saved: 'beta', argv: [], present: true, want: 'null' },
    { running: 'release', saved: 'beta', argv: [], present: false, want: 'null' },
  ] as const)(
    'returns $want for a $running build with saved $saved and argv $argv',
    ({ running, saved, argv, present, want }) => {
      // given
      const exists = (path: string): boolean => path === betaTarget('/h').execPath && present;
      // when
      const got = startupTarget(running, saved, ['/app/maple', ...argv], '/h', exists);
      // then
      expect(got).toEqual(want === 'betaTarget' ? betaTarget('/h') : null);
    },
  );
});
