import { errorText } from '@shared/errors/errorText';
import type { InstructionsTarget } from '@shared/types/app/instructionsTarget';

export async function restoreMainInstructions(target: InstructionsTarget): Promise<void> {
  try {
    const { instructions, main } = await target.readCommits();
    if (instructions === null || instructions === main) {
      return;
    }
    await target.restoreMain();
  } catch (err) {
    throw new Error(`restoring main instructions: ${errorText(err)}`);
  }
}
