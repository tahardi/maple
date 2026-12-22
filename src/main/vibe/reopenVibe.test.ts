import { describe, expect, test, vi } from 'vitest';
import { REOPEN_VIBE_FLAG, reopenVibe } from './reopenVibe';

describe('reopenVibe', () => {
  test('opens the Vibe tab in the last project after a restart into vibe', async () => {
    // given
    const open = vi.fn(() => Promise.resolve(null));
    // when
    await reopenVibe(['electron', '/wts/maple-vibe', REOPEN_VIBE_FLAG], 'MPL', open);
    // then
    expect(open).toHaveBeenCalledWith('MPL');
  });

  test.each([
    { name: 'a plain launch', argv: ['electron', '/wts/maple-vibe'], lastProject: 'MPL' },
    { name: 'no last project', argv: ['electron', REOPEN_VIBE_FLAG], lastProject: null },
  ])('does nothing on $name', async ({ argv, lastProject }) => {
    // given
    const open = vi.fn(() => Promise.resolve(null));
    // when
    await reopenVibe(argv, lastProject, open);
    // then
    expect(open).not.toHaveBeenCalled();
  });

  test('throws reopening the Vibe tab when it fails', async () => {
    // given
    const open = vi.fn(() => Promise.reject(new Error('resuming vibe session: gone')));
    // when
    const got = reopenVibe([REOPEN_VIBE_FLAG], 'MPL', open);
    // then
    await expect(got).rejects.toThrow('reopening the Vibe tab: resuming vibe session: gone');
  });
});
