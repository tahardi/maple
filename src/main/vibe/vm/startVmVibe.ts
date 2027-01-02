import { posix } from 'node:path';
import type { Runner } from '@main/remote/runner';
import type { LaunchTarget } from '@main/app/channel/channelTargets';

const START = 'log=$1; shift; mkdir -p "$(dirname "$log")"; setsid -f "$@" > "$log" 2>&1 < /dev/null';

export async function startVmVibe(runner: Runner, target: LaunchTarget, home: string): Promise<void> {
  const result = await runner.exec([
    'sh',
    '-c',
    START,
    'sh',
    posix.join(home, '.local/state/maple/vibe.log'),
    'env',
    'DISPLAY=:1',
    'MAPLE_LOCAL_RUNNER=1',
    `MAPLE_CONFIG_DIR=${posix.join(home, '.config/maple')}`,
    target.execPath,
    ...target.args,
  ]);
  if (result.code !== 0) {
    throw new Error(
      `starting Vibemode in the VM: ${result.stderr.trim() || `exiting with code ${String(result.code)}`}`,
    );
  }
}
