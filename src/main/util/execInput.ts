import { execFile } from 'node:child_process';

export type ExecResult = { code: number; stdout: string; stderr: string };

export type ExecInput = (args: string[], input: string | null, timeoutMs: number) => Promise<ExecResult>;

export function execInput(cmd: string): ExecInput {
  return (args, input, timeoutMs) =>
    new Promise((resolve) => {
      const child = execFile(cmd, args, { timeout: timeoutMs }, (error, stdout, stderr) => {
        const code = !error ? 0 : error.code === 'ENOENT' ? 127 : typeof error.code === 'number' ? error.code : 1;
        resolve({ code, stdout, stderr: error?.killed === true ? `timing out after ${String(timeoutMs)}ms` : stderr });
      });
      child.stdin?.on('error', () => undefined);
      child.stdin?.end(input ?? '');
    });
}
