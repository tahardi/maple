import type { Runner } from '@main/app/preflight';
import { betaTarget, type LaunchTarget } from '@main/app/channel/channelTargets';
import { errorText } from '@shared/errors/errorText';
import type { InstructionsTarget } from '@shared/types/app/instructionsTarget';
import { betaTip } from './betaTip';
import { DOTCLAUDE_REPO } from './betaRepos';
import { REOPEN_BETA_FLAG } from './reopenBeta';

export type RestartDeps = {
  run: Runner;
  target: InstructionsTarget;
  worktreesDir: string;
  home: string;
  build: () => Promise<void>;
  relaunch: (target: LaunchTarget) => void;
};

export async function restartIntoBeta(deps: RestartDeps): Promise<void> {
  const sha = await betaTip(deps.run, DOTCLAUDE_REPO);
  try {
    await deps.target.installBeta(sha);
  } catch (err) {
    throw new Error(`installing beta instructions: ${errorText(err)}`);
  }
  await deps.build();
  const target = betaTarget(deps.worktreesDir, deps.home);
  deps.relaunch({ ...target, args: [...target.args, REOPEN_BETA_FLAG] });
}
