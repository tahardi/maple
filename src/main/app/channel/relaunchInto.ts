import type { LaunchTarget } from './channelTargets';

export function relaunchInto(
  target: LaunchTarget,
  relaunch: (target: LaunchTarget) => void,
  env: NodeJS.ProcessEnv = process.env,
): void {
  delete env.ELECTRON_RENDERER_URL;
  relaunch(target);
}
