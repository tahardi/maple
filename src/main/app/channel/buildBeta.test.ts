import { describe, expect, test, vi } from 'vitest';
import { buildBeta } from './buildBeta';

describe('buildBeta', () => {
  test('runs make beta-build in the beta worktree and names it as beta_dir, with a ten minute timeout', async () => {
    // given
    const run = vi.fn(() => Promise.resolve({ code: 0, stderr: '' }));
    // when
    await buildBeta('/h/Documents/code/wts/maple-beta', run);
    // then
    expect(run).toHaveBeenCalledWith(
      'make',
      ['-C', '/h/Documents/code/wts/maple-beta', 'beta-build', 'beta_dir=/h/Documents/code/wts/maple-beta'],
      600_000,
    );
  });

  test('throws the last stderr lines when the build fails', async () => {
    // given
    const lines = Array.from({ length: 25 }, (_, i) => `line ${String(i + 1)}`);
    const run = vi.fn(() => Promise.resolve({ code: 2, stderr: `${lines.join('\n')}\n` }));
    // when
    const got = buildBeta('/h/Documents/code/wts/maple-beta', run);
    // then
    await expect(got).rejects.toThrow(`building beta: ${lines.slice(5).join('\n')}`);
  });

  test('throws when the build is killed with no exit code', async () => {
    // given
    const run = vi.fn(() => Promise.resolve({ code: null, stderr: 'timing out after 600s' }));
    // when
    const got = buildBeta('/h/Documents/code/wts/maple-beta', run);
    // then
    await expect(got).rejects.toThrow('building beta: timing out after 600s');
  });
});
