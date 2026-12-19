import { describe, expect, test, vi } from 'vitest';
import { rememberBeta } from './rememberBeta';

describe('rememberBeta', () => {
  test.each([
    { running: 'beta', saved: 'release', want: ['beta'] },
    { running: 'beta', saved: 'beta', want: [] },
    { running: 'release', saved: 'release', want: [] },
    { running: 'release', saved: 'beta', want: [] },
  ] as const)('saves $want for a $running build with saved $saved', async ({ running, saved, want }) => {
    // given
    const save = vi.fn(() => Promise.resolve());
    // when
    await rememberBeta(running, saved, save);
    // then
    expect(save.mock.calls.map(([channel]: unknown[]) => channel)).toEqual(want);
  });
});
