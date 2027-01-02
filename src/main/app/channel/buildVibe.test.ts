import { describe, expect, test, vi } from 'vitest';
import { buildVibe } from './buildVibe';

describe('buildVibe', () => {
  test('runs make vibe-build in the vibe worktree and names it as vibe_dir, with a ten minute timeout', async () => {
    // given
    const run = vi.fn(() => Promise.resolve({ code: 0, stderr: '' }));
    // when
    await buildVibe('/h/Documents/code/wts/maple-vibe', run);
    // then
    expect(run).toHaveBeenCalledWith(
      'make',
      ['-C', '/h/Documents/code/wts/maple-vibe', 'vibe-build', 'vibe_dir=/h/Documents/code/wts/maple-vibe'],
      600_000,
    );
  });

  test('runs make from another folder when given one', async () => {
    // given
    const run = vi.fn(() => Promise.resolve({ code: 0, stderr: '' }));
    // when
    await buildVibe('/vm/wts/maple-vibe', run, '/vm/maple');
    // then
    expect(run).toHaveBeenCalledWith('make', ['-C', '/vm/maple', 'vibe-build', 'vibe_dir=/vm/wts/maple-vibe'], 600_000);
  });

  test('throws the last stderr lines when the build fails', async () => {
    // given
    const lines = Array.from({ length: 25 }, (_, i) => `line ${String(i + 1)}`);
    const run = vi.fn(() => Promise.resolve({ code: 2, stderr: `${lines.join('\n')}\n` }));
    // when
    const got = buildVibe('/h/Documents/code/wts/maple-vibe', run);
    // then
    await expect(got).rejects.toThrow(`building vibe: ${lines.slice(5).join('\n')}`);
  });

  test('throws when the build is killed with no exit code', async () => {
    // given
    const run = vi.fn(() => Promise.resolve({ code: null, stderr: 'timing out after 600s' }));
    // when
    const got = buildVibe('/h/Documents/code/wts/maple-vibe', run);
    // then
    await expect(got).rejects.toThrow('building vibe: timing out after 600s');
  });
});
