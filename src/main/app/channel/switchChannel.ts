import type { Channel } from '@shared/types/app/channel';
import type { ChannelInfo } from '@shared/types/app/channelInfo';
import type { BuildInfo } from '@main/app/buildInfo';
import { betaTarget, betaWorktree, releaseTarget, type LaunchTarget } from './channelTargets';

type SwitchDeps = {
  current: Channel;
  home: string;
  exists: (path: string) => Promise<boolean>;
  build: () => Promise<void>;
  save: (channel: Channel) => Promise<void>;
  relaunch: (target: LaunchTarget) => void;
};

type InfoDeps = {
  build: BuildInfo;
  version: string;
  home: string;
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
  await deps.build();
  await deps.save('beta');
  deps.relaunch(betaTarget(deps.home));
}

export async function channelInfo(deps: InfoDeps): Promise<ChannelInfo> {
  const { build, version, home } = deps;
  const onBeta = build.channel === 'beta';
  const other = onBeta ? releaseTarget(home).execPath : betaWorktree(home);
  const switchable = await deps.exists(other);
  const missing = onBeta
    ? 'No release installed. Run make install.'
    : 'No beta worktree at ~/Documents/code/wts/maple-beta. Run make beta once.';
  return {
    channel: build.channel,
    version,
    sha: build.sha,
    built: build.date,
    switchable,
    reason: switchable ? null : missing,
  };
}
