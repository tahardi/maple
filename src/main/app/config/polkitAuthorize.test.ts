import { describe, expect, test, vi } from 'vitest';
import { polkitAuthorize } from './polkitAuthorize';

describe('polkitAuthorize', () => {
  test.each([
    { name: 'true when pkexec succeeds', run: () => Promise.resolve(), expected: true },
    { name: 'false when pkexec is refused or cancelled', run: () => Promise.reject(new Error('126')), expected: false },
  ])('returns $name', async ({ run, expected }) => {
    // given
    const exec = vi.fn(run);
    // when
    const ok = await polkitAuthorize(['remote'], exec);
    // then
    expect(ok).toBe(expected);
    expect(exec).toHaveBeenCalledWith('pkexec', ['/usr/bin/true'], { timeout: 120_000 });
  });
});
