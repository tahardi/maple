import { errorText } from '@shared/errors/errorText';
import { MAX_BUFFER, type ExecResult, type Runner } from '@main/remote/runner';

export const NO_FSMONITOR = ['-c', 'core.fsmonitor=false'];

export async function runGit(
  runner: Runner,
  cwd: string,
  args: string[],
  okCodes = [0],
  env: Record<string, string> = {},
): Promise<ExecResult> {
  const pairs = Object.entries(env).map(([key, value]) => `${key}=${value}`);
  const git = ['git', ...NO_FSMONITOR, ...args];
  const cmd = pairs.length === 0 ? git : ['env', ...pairs, ...git];

  let result: ExecResult;
  try {
    result = await runner.exec(cmd, { cwd, maxBuffer: MAX_BUFFER });
  } catch (err) {
    throw new Error(`running git ${args.join(' ')}: ${errorText(err)}`, { cause: err });
  }

  if (!okCodes.includes(result.code)) {
    throw new Error(`running git ${args.join(' ')}: ${result.stderr.trim()}`);
  }
  return result;
}

export function splitZ(output: string): string[] {
  return output.split('\0').filter((part) => part !== '');
}

export async function showOrNull(runner: Runner, worktree: string, base: string, path: string): Promise<string | null> {
  const result = await runGit(runner, worktree, ['show', `${base}:${path}`], [0, 128]);
  return result.code === 128 ? null : result.stdout;
}
