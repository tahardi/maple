import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { appLogger } from '@main/app/log/log';
import { errorText } from '@shared/errors/errorText';

type Exec = (file: string, args: string[], options: { timeout: number }) => Promise<unknown>;

const execFileAsync: Exec = promisify(execFile);

export async function polkitAuthorize(keys: readonly string[], exec: Exec = execFileAsync): Promise<boolean> {
  try {
    await exec('pkexec', ['/usr/bin/true'], { timeout: 120_000 });
    appLogger.info('config', 'authorized', { keys });
    return true;
  } catch (err) {
    appLogger.warn('config', 'not authorized', { keys, error: errorText(err) });
    return false;
  }
}
