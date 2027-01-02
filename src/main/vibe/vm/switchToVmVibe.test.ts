import { describe, expect, test, vi } from 'vitest';
import { switchToVmVibe } from './switchToVmVibe';

const SHA = 'b'.repeat(40);

function deps(fail: string | null = null) {
  const order: string[] = [];
  const step = (name: string) => () => {
    order.push(name);
    return name === fail ? Promise.reject(new Error(`${name}: boom`)) : Promise.resolve();
  };
  return {
    order,
    run: vi.fn(() => Promise.resolve({ stdout: `${SHA}\n`, stderr: '', code: 0 })),
    target: { readCommits: vi.fn(), installVibe: vi.fn(step('install')), restoreMain: vi.fn() },
    build: step('build'),
    start: step('start'),
    openDisplay: step('display'),
  };
}

describe('switchToVmVibe', () => {
  test('installs the vibe tip, builds, starts vibe in the VM, then opens the viewer', async () => {
    // given
    const d = deps();
    // when
    await switchToVmVibe(d);
    // then
    expect(d.target.installVibe).toHaveBeenCalledWith(SHA);
    expect(d.order).toEqual(['install', 'build', 'start', 'display']);
  });

  test.each([
    { fail: 'install', want: 'installing vibe instructions: install: boom', order: ['install'] },
    { fail: 'build', want: 'build: boom', order: ['install', 'build'] },
    { fail: 'start', want: 'start: boom', order: ['install', 'build', 'start'] },
    { fail: 'display', want: 'display: boom', order: ['install', 'build', 'start', 'display'] },
  ])('stops at a failed $fail', async ({ fail, want, order }) => {
    // given
    const d = deps(fail);
    // when
    const got = switchToVmVibe(d);
    // then
    await expect(got).rejects.toThrow(want);
    expect(d.order).toEqual(order);
  });
});
