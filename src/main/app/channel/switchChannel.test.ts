import { describe, expect, test, vi } from 'vitest';
import type { Channel } from '@shared/types/app/channel';
import { channelInfo, switchChannel } from './switchChannel';
import { vibeTarget, releaseTarget } from './channelTargets';

function deps(current: Channel, build: () => Promise<void> = () => Promise.resolve()) {
  const order: string[] = [];
  return {
    order,
    current,
    home: '/h',
    worktreesDir: '~/Documents/code/wts' as string | null,
    desktop: true,
    vmVibe: null as (() => Promise<void>) | null,
    exists: vi.fn(() => Promise.resolve(true)),
    build: vi.fn(async (dir: string) => {
      await build();
      order.push(`build ${dir}`);
    }),
    save: vi.fn((channel: Channel) => {
      order.push(`save ${channel}`);
      return Promise.resolve();
    }),
    relaunch: vi.fn(() => {
      order.push('relaunch');
    }),
  };
}

describe('switchChannel', () => {
  test('rejects switching to the channel already running', async () => {
    // given
    const d = deps('vibe');
    // when
    const got = switchChannel('vibe', d);
    // then
    await expect(got).rejects.toThrow('switching channel: already running vibe');
  });

  test('rejects switching to release when none is installed', async () => {
    // given
    const d = deps('vibe');
    d.exists.mockResolvedValue(false);
    // when
    const got = switchChannel('release', d);
    // then
    await expect(got).rejects.toThrow(
      'switching to release: no release at /h/.local/share/maple/app/maple; run make install',
    );
    expect(d.save).not.toHaveBeenCalled();
    expect(d.relaunch).not.toHaveBeenCalled();
  });

  test.each([
    { case: 'outside Maple (H)', desktop: false, worktreesDir: '~/wts', want: 'vibe runs only in Maple (H) in 1.0' },
    { case: 'before the config loads', desktop: true, worktreesDir: null, want: 'the config is not loaded' },
  ])('rejects switching to vibe $case', async ({ desktop, worktreesDir, want }) => {
    // given
    const d = { ...deps('release'), desktop, worktreesDir };
    // when
    const got = switchChannel('vibe', d);
    // then
    await expect(got).rejects.toThrow(`switching to vibe: ${want}`);
    expect(d.build).not.toHaveBeenCalled();
    expect(d.save).not.toHaveBeenCalled();
    expect(d.relaunch).not.toHaveBeenCalled();
  });

  test('builds vibe, saves the choice, then relaunches into vibe', async () => {
    // given
    const d = deps('release');
    // when
    await switchChannel('vibe', d);
    // then
    expect(d.order).toEqual(['build /h/Documents/code/wts/maple-vibe', 'save vibe', 'relaunch']);
    expect(d.relaunch).toHaveBeenCalledWith(vibeTarget('~/Documents/code/wts', '/h'));
  });

  test('leaves the choice and relaunch alone when the vibe build fails', async () => {
    // given
    const d = deps('release', () => Promise.reject(new Error('building vibe: boom')));
    // when
    const got = switchChannel('vibe', d);
    // then
    await expect(got).rejects.toThrow('building vibe: boom');
    expect(d.save).not.toHaveBeenCalled();
    expect(d.relaunch).not.toHaveBeenCalled();
  });

  test('switches to vibe in the VM without building here, saving the choice, or relaunching', async () => {
    // given
    const vmVibe = vi.fn(() => Promise.resolve());
    const d = { ...deps('release'), desktop: false, vmVibe };
    // when
    await switchChannel('vibe', d);
    // then
    expect(vmVibe).toHaveBeenCalledOnce();
    expect(d.order).toEqual([]);
  });

  test('passes a VM switch failure through', async () => {
    // given
    const d = { ...deps('release'), vmVibe: () => Promise.reject(new Error('opening the VM viewer: x')) };
    // when
    const got = switchChannel('vibe', d);
    // then
    await expect(got).rejects.toThrow('opening the VM viewer: x');
    expect(d.save).not.toHaveBeenCalled();
    expect(d.relaunch).not.toHaveBeenCalled();
  });

  test('saves release and relaunches into the installed release without building', async () => {
    // given
    const d = deps('vibe');
    // when
    await switchChannel('release', d);
    // then
    expect(d.order).toEqual(['save release', 'relaunch']);
    expect(d.build).not.toHaveBeenCalled();
    expect(d.relaunch).toHaveBeenCalledWith(releaseTarget('/h'));
  });
});

describe('channelInfo', () => {
  const WORKTREE = '/h/Documents/code/wts/maple-vibe';
  const RELEASE = '/h/.local/share/maple/app/maple';
  test.each([
    {
      case: 'a release build sees the vibe worktree',
      channel: 'release' as const,
      desktop: true,
      worktreesDir: '~/Documents/code/wts',
      exists: true,
      available: 'switchable',
      reason: null,
      path: WORKTREE,
    },
    {
      case: 'a release build has no vibe worktree',
      channel: 'release' as const,
      desktop: true,
      worktreesDir: '~/Documents/code/wts',
      exists: false,
      available: 'unavailable',
      reason: `No Vibemode worktree at ${WORKTREE}; run make vibe vibe_dir=${WORKTREE} once`,
      path: WORKTREE,
    },
    {
      case: 'a release build runs outside Maple (H)',
      channel: 'release' as const,
      desktop: false,
      worktreesDir: '~/Documents/code/wts',
      exists: true,
      available: 'unavailable',
      reason: 'Vibemode runs only in Maple (H) in 1.0',
      path: null,
    },
    {
      case: 'a release build has no config yet',
      channel: 'release' as const,
      desktop: true,
      worktreesDir: null,
      exists: true,
      available: 'unavailable',
      reason: 'Vibemode needs a loaded config to find its worktree',
      path: null,
    },
    {
      case: 'a release build drives the VM',
      channel: 'release' as const,
      desktop: false,
      vm: true,
      worktreesDir: '~/Documents/code/wts',
      exists: false,
      available: 'switchable',
      reason: null,
      path: null,
    },
    {
      case: 'a vibe build sees the installed release',
      channel: 'vibe' as const,
      desktop: true,
      worktreesDir: '~/Documents/code/wts',
      exists: true,
      available: 'switchable',
      reason: null,
      path: RELEASE,
    },
    {
      case: 'a vibe build has no release installed',
      channel: 'vibe' as const,
      desktop: true,
      worktreesDir: '~/Documents/code/wts',
      exists: false,
      available: 'unavailable',
      reason: 'No release installed. Run make install.',
      path: RELEASE,
    },
  ])(
    'reports the other channel as $available when $case',
    async ({ channel, desktop, vm = false, worktreesDir, exists, available, reason, path }) => {
      // given
      const check = vi.fn(() => Promise.resolve(exists));
      const build = { sha: 'abc1234', date: '2026-12-19T10:00:00.000Z', channel };
      // when
      const got = await channelInfo({
        build,
        version: '0.1.0',
        home: '/h',
        worktreesDir,
        desktop,
        vm,
        exists: check,
      });
      // then
      expect(got).toEqual({
        channel,
        version: '0.1.0',
        sha: 'abc1234',
        built: '2026-12-19T10:00:00.000Z',
        switchable: available === 'switchable',
        reason,
        host: desktop,
      });
      expect(check.mock.calls).toEqual(path === null ? [] : [[path]]);
    },
  );
});
