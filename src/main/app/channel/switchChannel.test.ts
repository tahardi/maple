import { describe, expect, test, vi } from 'vitest';
import type { Channel } from '@shared/types/app/channel';
import { channelInfo, switchChannel } from './switchChannel';
import { betaTarget, releaseTarget } from './channelTargets';

function deps(current: Channel, build: () => Promise<void> = () => Promise.resolve()) {
  const order: string[] = [];
  return {
    order,
    current,
    home: '/h',
    exists: vi.fn(() => Promise.resolve(true)),
    build: vi.fn(async () => {
      await build();
      order.push('build');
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
    const d = deps('beta');
    // when
    const got = switchChannel('beta', d);
    // then
    await expect(got).rejects.toThrow('switching channel: already running beta');
  });

  test('rejects switching to release when none is installed', async () => {
    // given
    const d = deps('beta');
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

  test('builds beta, saves the choice, then relaunches into beta', async () => {
    // given
    const d = deps('release');
    // when
    await switchChannel('beta', d);
    // then
    expect(d.order).toEqual(['build', 'save beta', 'relaunch']);
    expect(d.relaunch).toHaveBeenCalledWith(betaTarget('/h'));
  });

  test('leaves the choice and relaunch alone when the beta build fails', async () => {
    // given
    const d = deps('release', () => Promise.reject(new Error('building beta: boom')));
    // when
    const got = switchChannel('beta', d);
    // then
    await expect(got).rejects.toThrow('building beta: boom');
    expect(d.save).not.toHaveBeenCalled();
    expect(d.relaunch).not.toHaveBeenCalled();
  });

  test('saves release and relaunches into the installed release without building', async () => {
    // given
    const d = deps('beta');
    // when
    await switchChannel('release', d);
    // then
    expect(d.order).toEqual(['save release', 'relaunch']);
    expect(d.build).not.toHaveBeenCalled();
    expect(d.relaunch).toHaveBeenCalledWith(releaseTarget('/h'));
  });
});

describe('channelInfo', () => {
  test.each([
    {
      case: 'a release build sees the beta worktree',
      channel: 'release' as const,
      exists: true,
      available: 'switchable',
      reason: null,
      path: '/h/Documents/code/wts/maple-beta',
    },
    {
      case: 'a release build has no beta worktree',
      channel: 'release' as const,
      exists: false,
      available: 'unavailable',
      reason: 'No beta worktree at ~/Documents/code/wts/maple-beta. Run make beta once.',
      path: '/h/Documents/code/wts/maple-beta',
    },
    {
      case: 'a beta build sees the installed release',
      channel: 'beta' as const,
      exists: true,
      available: 'switchable',
      reason: null,
      path: '/h/.local/share/maple/app/maple',
    },
    {
      case: 'a beta build has no release installed',
      channel: 'beta' as const,
      exists: false,
      available: 'unavailable',
      reason: 'No release installed. Run make install.',
      path: '/h/.local/share/maple/app/maple',
    },
  ])('reports the other channel as $available when $case', async ({ channel, exists, available, reason, path }) => {
    // given
    const check = vi.fn(() => Promise.resolve(exists));
    const build = { sha: 'abc1234', date: '2026-12-19T10:00:00.000Z', channel };
    // when
    const got = await channelInfo({ build, version: '0.1.0', home: '/h', exists: check });
    // then
    expect(got).toEqual({
      channel,
      version: '0.1.0',
      sha: 'abc1234',
      built: '2026-12-19T10:00:00.000Z',
      switchable: available === 'switchable',
      reason,
    });
    expect(check).toHaveBeenCalledWith(path);
  });
});
