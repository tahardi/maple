import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { Notification } from 'electron';
import { appLogger } from '@main/app/log/log';
import { isMissing } from '@main/util/isMissing';
import { errorText } from '@shared/errors/errorText';

type Exec = (file: string, args: string[], options: { timeout: number }) => Promise<{ stdout: string }>;

const execFileAsync: Exec = promisify(execFile);

function showTouchNotice(keys: readonly string[]): void {
  new Notification({ title: 'Touch your YubiKey', body: `to change Maple's settings: ${keys.join(', ')}` }).show();
}

export async function touchAuthorize(
  keys: readonly string[],
  exec: Exec = execFileAsync,
  announce: (keys: readonly string[]) => void = showTouchNotice,
): Promise<boolean> {
  try {
    announce(keys);
    const { stdout } = await exec('xena', ['secrets', 'verify', 'touch-check'], { timeout: 60_000 });
    if (!stdout.split('\n').includes('ok touch-check')) {
      throw new Error('checking YubiKey touch: xena did not confirm it');
    }
    appLogger.info('config', 'YubiKey touched', { keys });
    return true;
  } catch (err) {
    appLogger.warn('config', 'no YubiKey touch', { keys, error: errorText(err) });
    if (isMissing(err)) {
      throw new Error('authorizing settings change: Xena is not installed, so Maple cannot check your YubiKey', {
        cause: err,
      });
    }
    return false;
  }
}
