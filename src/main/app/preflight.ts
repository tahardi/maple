import { execFile } from 'node:child_process';
import { access } from 'node:fs/promises';
import { join } from 'node:path';
import type { PreflightProblem } from '@shared/types/app/preflightProblem';
import type { Runner as Remote } from '@main/remote/runner';
import { errorText } from '@shared/errors/errorText';
import { appLogger, type Logger } from '@main/app/log/log';
import { COMMAND_TIMEOUT_MS } from '@main/util/commandTimeout';

export type Runner = (
  cmd: string,
  args: string[],
  cwd?: string,
  timeoutMs?: number,
) => Promise<{ code: number; stdout: string; stderr: string }>;

export const defaultRunner: Runner = (cmd, args, cwd, timeoutMs = COMMAND_TIMEOUT_MS) =>
  new Promise((resolve) => {
    execFile(cmd, args, { cwd, timeout: timeoutMs }, (error, stdout, stderr) => {
      const code = !error ? 0 : error.code === 'ENOENT' ? 127 : typeof error.code === 'number' ? error.code : 1;
      const timedOut = error?.killed === true;
      resolve({ code, stdout, stderr: timedOut ? `timing out after ${String(timeoutMs)}ms` : stderr });
    });
  });

const SSH_FAILED = 255;

const desktopTools = [
  { tool: 'gh', args: ['--version'] },
  { tool: 'ssh', args: ['-V'] },
] as const;
const vmTools = [
  { tool: 'claude', args: ['--version'] },
  { tool: 'git', args: ['--version'] },
  { tool: 'tmux', args: ['-V'] },
  { tool: 'jq', args: ['--version'] },
] as const;

export async function runPreflight(
  run: Runner,
  remote: Remote,
  home: string,
  jiraEnvPath: string,
  plannerDirs: string[],
  logger: Logger = appLogger,
): Promise<PreflightProblem[]> {
  const problems: PreflightProblem[] = [];
  for (const { tool, args } of desktopTools) {
    if ((await run(tool, [...args])).code === 127) {
      problems.push({ tool, message: `${tool} is not on PATH` });
    }
  }

  if (!problems.some((p) => p.tool === 'gh') && (await run('gh', ['auth', 'status'])).code !== 0) {
    problems.push({ tool: 'gh-auth', message: 'gh is not logged in; run gh auth login' });
  }

  for (const { tool, args } of vmTools) {
    try {
      const result = await remote.exec([tool, ...args]);
      if (result.code === 127) {
        problems.push({ tool, message: `${tool} is not on PATH` });
      } else if (result.code === SSH_FAILED) {
        problems.push({ tool, message: `checking ${tool} in the VM: ${result.stderr.trim() || 'exit code 255'}` });
      }
    } catch (err) {
      problems.push({ tool, message: `checking ${tool} in the VM: ${errorText(err)}` });
    }
  }

  try {
    await access(jiraEnvPath);
  } catch {
    problems.push({ tool: 'jira-env', message: `Jira credentials file ${jiraEnvPath} does not exist` });
  }

  const trusted = await trustedFolders(remote, home);
  for (const plannerDir of plannerDirs.filter((d) => !trusted.has(d))) {
    problems.push({
      tool: 'claude-trust',
      message: `trusting folder: ${plannerDir} is not trusted by Claude, run claude there once and choose Yes`,
    });
  }

  for (const { tool, message } of problems) {
    logger.warn('preflight', 'problem', { tool, message });
  }
  if (problems.length === 0) {
    logger.info('preflight', 'passed');
  }
  return problems;
}

async function trustedFolders(remote: Remote, home: string): Promise<Set<string>> {
  let parsed: unknown;
  try {
    parsed = JSON.parse((await remote.readFile(join(home, '.claude.json'))).toString('utf8'));
  } catch {
    return new Set();
  }
  const projects = typeof parsed === 'object' && parsed !== null && 'projects' in parsed ? parsed.projects : null;
  if (typeof projects !== 'object' || projects === null) {
    return new Set();
  }
  return new Set(
    Object.entries(projects)
      .filter(([, value]: [string, unknown]) => isTrusted(value))
      .map(([path]) => path),
  );
}

function isTrusted(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    'hasTrustDialogAccepted' in value &&
    value.hasTrustDialogAccepted === true
  );
}
