import { describe, expect, test, vi } from 'vitest';
import { polkitAuthorize } from './polkitAuthorize';

describe('polkitAuthorize', () => {
  test.each([
    { name: 'true when the password is given', run: () => Promise.resolve(), expected: true },
    {
      name: 'false when the prompt is refused or cancelled',
      run: () => Promise.reject(new Error('3')),
      expected: false,
    },
  ])('returns $name', async ({ run, expected }) => {
    // given
    const exec = vi.fn(run);
    // when
    const ok = await polkitAuthorize(['remote'], exec);
    // then
    expect(ok).toBe(expected);
    expect(exec).toHaveBeenCalledWith(
      'pkcheck',
      ['--action-id', 'org.freedesktop.policykit.exec', '--allow-user-interaction', '--process', String(process.pid)],
      { timeout: 120_000 },
    );
  });
});
