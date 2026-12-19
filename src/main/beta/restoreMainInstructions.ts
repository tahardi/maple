import { appLogger, type Logger } from '@main/app/log/log';
import { errorText } from '@shared/errors/errorText';
import type { InstructionsTarget } from '@shared/types/app/instructionsTarget';

export async function restoreMainInstructions(target: InstructionsTarget, logger: Logger = appLogger): Promise<void> {
  try {
    const { instructions, main } = await target.readCommits();
    if (instructions === null || instructions === main) {
      return;
    }
    await target.restoreMain();
    logger.info('app', 'restored main instructions', { from: instructions, to: main });
  } catch (err) {
    throw new Error(`restoring main instructions: ${errorText(err)}`);
  }
}
