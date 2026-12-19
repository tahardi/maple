import { describe, expect, test, vi } from 'vitest';
import { REOPEN_BETA_FLAG, reopenBeta } from './reopenBeta';

describe('reopenBeta', () => {
  test('opens the Beta tab in the last project after a restart into beta', async () => {
    // given
    const open = vi.fn(() => Promise.resolve(null));
    // when
    await reopenBeta(['electron', '/wts/maple-beta', REOPEN_BETA_FLAG], 'MPL', open);
    // then
    expect(open).toHaveBeenCalledWith('MPL');
  });

  test.each([
    { name: 'a plain launch', argv: ['electron', '/wts/maple-beta'], lastProject: 'MPL' },
    { name: 'no last project', argv: ['electron', REOPEN_BETA_FLAG], lastProject: null },
  ])('does nothing on $name', async ({ argv, lastProject }) => {
    // given
    const open = vi.fn(() => Promise.resolve(null));
    // when
    await reopenBeta(argv, lastProject, open);
    // then
    expect(open).not.toHaveBeenCalled();
  });

  test('throws reopening the Beta tab when it fails', async () => {
    // given
    const open = vi.fn(() => Promise.reject(new Error('resuming beta session: gone')));
    // when
    const got = reopenBeta([REOPEN_BETA_FLAG], 'MPL', open);
    // then
    await expect(got).rejects.toThrow('reopening the Beta tab: resuming beta session: gone');
  });
});
