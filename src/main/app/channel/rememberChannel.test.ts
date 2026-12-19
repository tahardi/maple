import { describe, expect, test, vi } from 'vitest';
import { rememberChannel } from './rememberChannel';

describe('rememberChannel', () => {
  test.each([
    { running: 'beta', saved: 'release', argv: [], want: ['beta'] },
    { running: 'beta', saved: 'beta', argv: [], want: [] },
    { running: 'release', saved: 'release', argv: [], want: [] },
    { running: 'release', saved: 'beta', argv: [], want: [] },
    { running: 'release', saved: 'beta', argv: ['--release'], want: ['release'] },
    { running: 'release', saved: 'release', argv: ['--release'], want: [] },
  ] as const)(
    'saves $want for a $running build with saved $saved and argv $argv',
    async ({ running, saved, argv, want }) => {
      // given
      const save = vi.fn(() => Promise.resolve());
      // when
      await rememberChannel(running, saved, ['/app/maple', ...argv], save);
      // then
      expect(save.mock.calls.map(([channel]: unknown[]) => channel)).toEqual(want);
    },
  );
});
