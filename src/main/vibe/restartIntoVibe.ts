import type { Runner } from '@main/app/preflight';
import { vibeTarget, type LaunchTarget } from '@main/app/channel/channelTargets';
import { errorText } from '@shared/errors/errorText';
import type { InstructionsTarget } from '@shared/types/app/instructionsTarget';
import { vibeTip } from './vibeTip';
import { DOTCLAUDE_REPO } from './vibeRepos';
import { REOPEN_VIBE_FLAG } from './reopenVibe';

export type RestartDeps = {
  run: Runner;
  target: InstructionsTarget;
  worktreesDir: string;
  home: string;
  build: () => Promise<void>;
  relaunch: (target: LaunchTarget) => void;
};

export async function restartIntoVibe(deps: RestartDeps): Promise<void> {
  const sha = await vibeTip(deps.run, DOTCLAUDE_REPO);
  try {
    await deps.target.installVibe(sha);
  } catch (err) {
    throw new Error(`installing vibe instructions: ${errorText(err)}`);
  }
  await deps.build();
  const target = vibeTarget(deps.worktreesDir, deps.home);
  deps.relaunch({ ...target, args: [...target.args, REOPEN_VIBE_FLAG] });
}
