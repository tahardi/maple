import { errorText } from '@shared/errors/errorText';

export const REOPEN_VIBE_FLAG = '--reopen-vibe';

export async function reopenVibe(
  argv: readonly string[],
  lastProject: string | null,
  open: (projectKey: string) => Promise<unknown>,
): Promise<void> {
  if (!argv.includes(REOPEN_VIBE_FLAG) || lastProject === null) {
    return;
  }
  try {
    await open(lastProject);
  } catch (err) {
    throw new Error(`reopening the Vibe tab: ${errorText(err)}`);
  }
}
