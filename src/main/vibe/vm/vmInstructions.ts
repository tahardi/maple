import { readVmFile } from '@main/remote/readVmFile';
import type { Runner } from '@main/remote/runner';
import type { InstructionsTarget } from '@shared/types/app/instructionsTarget';
import { INSTALL_TIMEOUT_MS } from '../hostInstructions';
import { SHA } from '../vibeRepos';

export const INSTRUCTIONS_COMMIT_FILE = '/etc/claude-code/instructions-commit';
export const MAIN_COMMIT_FILE = '/etc/claude-code/dotclaude-commit';

export function vmInstructions(reader: Runner, xena: Runner): InstructionsTarget {
  const read = async (path: string): Promise<string | null> => {
    const text = (await readVmFile(reader, path, 'reading the VM instructions commit'))?.trim() ?? null;
    return text !== null && SHA.test(text) ? text : null;
  };
  const install = async (to: string): Promise<void> => {
    const result = await xena.exec(['xena', 'vm', 'instructions', to], { input: 'y\n', timeout: INSTALL_TIMEOUT_MS });
    if (result.code !== 0) {
      throw new Error(
        `running xena vm instructions: ${result.stderr.trim() || `exiting with code ${String(result.code)}`}`,
      );
    }
  };
  return {
    readCommits: async () => ({
      instructions: await read(INSTRUCTIONS_COMMIT_FILE),
      main: await read(MAIN_COMMIT_FILE),
    }),
    installVibe: install,
    restoreMain: () => install('main'),
  };
}
