import type { Channel } from '@shared/types/app/channel';
import type { ChannelInfo } from '@shared/types/app/channelInfo';
import type { BuildInfo } from '@main/app/buildInfo';
import { vibeTarget, vibeWorktree, releaseTarget, type LaunchTarget } from './channelTargets';

type SwitchDeps = {
  current: Channel;
  home: string;
  worktreesDir: string | null;
  desktop: boolean;
  vmVibe: (() => Promise<void>) | null;
  exists: (path: string) => Promise<boolean>;
  build: (dir: string) => Promise<void>;
  save: (channel: Channel) => Promise<void>;
  relaunch: (target: LaunchTarget) => void;
};

type InfoDeps = {
  build: BuildInfo;
  version: string;
  home: string;
  worktreesDir: string | null;
  desktop: boolean;
  vm: boolean;
  exists: (path: string) => Promise<boolean>;
};

export async function switchChannel(to: Channel, deps: SwitchDeps): Promise<void> {
  if (to === deps.current) {
    throw new Error(`switching channel: already running ${to}`);
  }
  if (to === 'release') {
    const target = releaseTarget(deps.home);
    if (!(await deps.exists(target.execPath))) {
      throw new Error(`switching to release: no release at ${target.execPath}; run make install`);
    }
    await deps.save('release');
    deps.relaunch(target);
    return;
  }
  if (deps.vmVibe !== null) {
    await deps.vmVibe();
    return;
  }
  if (!deps.desktop) {
    throw new Error('switching to vibe: vibe runs only in Maple (H) in 1.0');
  }
  if (deps.worktreesDir === null) {
    throw new Error('switching to vibe: the config is not loaded');
  }
  await deps.build(vibeWorktree(deps.worktreesDir, deps.home));
  await deps.save('vibe');
  deps.relaunch(vibeTarget(deps.worktreesDir, deps.home));
}

async function vibeReason(deps: InfoDeps): Promise<string | null> {
  if (!deps.desktop && !deps.vm) {
    return 'Vibemode runs only in Maple (H) in 1.0';
  }
  if (deps.worktreesDir === null) {
    return 'Vibemode needs a loaded config to find its worktree';
  }
  if (deps.vm) {
    return null;
  }
  const dir = vibeWorktree(deps.worktreesDir, deps.home);
  return (await deps.exists(dir)) ? null : `No Vibemode worktree at ${dir}; run make vibe vibe_dir=${dir} once`;
}

async function releaseReason(deps: InfoDeps): Promise<string | null> {
  return (await deps.exists(releaseTarget(deps.home).execPath)) ? null : 'No release installed. Run make install.';
}

export async function channelInfo(deps: InfoDeps): Promise<ChannelInfo> {
  const { build, version } = deps;
  const reason = build.channel === 'vibe' ? await releaseReason(deps) : await vibeReason(deps);
  return {
    channel: build.channel,
    version,
    sha: build.sha,
    built: build.date,
    switchable: reason === null,
    reason,
    host: deps.desktop,
  };
}
