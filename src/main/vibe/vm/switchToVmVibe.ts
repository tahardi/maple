import type { Runner } from '@main/app/preflight';
import { errorText } from '@shared/errors/errorText';
import type { InstructionsTarget } from '@shared/types/app/instructionsTarget';
import { vibeTip } from '../vibeTip';
import { DOTCLAUDE_REPO } from '../vibeRepos';

export type VmVibeDeps = {
  run: Runner;
  target: InstructionsTarget;
  build: () => Promise<void>;
  start: () => Promise<void>;
  openDisplay: () => Promise<void>;
};

export async function switchToVmVibe(deps: VmVibeDeps): Promise<void> {
  const sha = await vibeTip(deps.run, DOTCLAUDE_REPO);
  try {
    await deps.target.installVibe(sha);
  } catch (err) {
    throw new Error(`installing vibe instructions: ${errorText(err)}`);
  }
  await deps.build();
  await deps.start();
  await deps.openDisplay();
}
