import { execFile } from 'node:child_process';

export type AnchorholdResult = { code: number; stdout: string; stderr: string };

export type AnchorholdExec = (args: string[], input: string | null, timeoutMs: number) => Promise<AnchorholdResult>;

export const anchorholdExec: AnchorholdExec = (args, input, timeoutMs) =>
  new Promise((resolve) => {
    const child = execFile('anchorhold', args, { timeout: timeoutMs }, (error, stdout, stderr) => {
      const code = !error ? 0 : error.code === 'ENOENT' ? 127 : typeof error.code === 'number' ? error.code : 1;
      resolve({ code, stdout, stderr: error?.killed === true ? `timing out after ${String(timeoutMs)}ms` : stderr });
    });
    child.stdin?.end(input ?? '');
  });
