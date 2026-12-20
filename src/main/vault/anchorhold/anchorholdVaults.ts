import { isAbsolute } from 'node:path';
import { z } from 'zod';
import type { Runner } from '@main/app/preflight';
import type { Vaults } from './vaults';

export const ANCHORHOLD_STATUS_TIMEOUT_MS = 20_000;

const NOT_FOUND = 127;

const statusSchema = z.object({
  vault: z.string().nullable(),
  vaults: z.array(
    z.object({
      name: z.string().regex(/^[a-z0-9][a-z0-9-]*$/),
      path: z.string().refine(isAbsolute),
      shared: z.boolean(),
      recall: z.boolean().default(true),
      exists: z.boolean(),
    }),
  ),
});

function failure(code: number, stderr: string): string {
  if (code === NOT_FOUND) {
    return "anchorhold is not installed or not on Maple's PATH";
  }
  if (stderr.startsWith('timing out after')) {
    return 'anchorhold status timed out';
  }
  const last = stderr
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '')
    .at(-1);
  return `anchorhold status failed: ${last ?? `exit code ${String(code)}`}`;
}

function parse(stdout: string): z.infer<typeof statusSchema> | null {
  try {
    const status = statusSchema.safeParse(JSON.parse(stdout));
    return status.success ? status.data : null;
  } catch {
    return null;
  }
}

export async function anchorholdVaults(run: Runner): Promise<Vaults> {
  const result = await run('anchorhold', ['status', '--json'], undefined, ANCHORHOLD_STATUS_TIMEOUT_MS);
  if (result.code !== 0) {
    throw new Error(`reading vaults: ${failure(result.code, result.stderr)}`);
  }
  const status = parse(result.stdout);
  if (status === null) {
    throw new Error('reading vaults: anchorhold status printed unreadable output');
  }
  if (status.vaults.length === 0) {
    throw new Error('reading vaults: anchorhold lists no vaults');
  }
  return {
    vaults: status.vaults,
    saveVault: status.vaults.find((v) => v.path === status.vault)?.name ?? null,
  };
}
