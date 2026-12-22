import { errorText } from '@shared/errors/errorText';

export const REOPEN_BETA_FLAG = '--reopen-beta';

export async function reopenBeta(
  argv: readonly string[],
  lastProject: string | null,
  open: (projectKey: string) => Promise<unknown>,
): Promise<void> {
  if (!argv.includes(REOPEN_BETA_FLAG) || lastProject === null) {
    return;
  }
  try {
    await open(lastProject);
  } catch (err) {
    throw new Error(`reopening the Vibe tab: ${errorText(err)}`);
  }
}
