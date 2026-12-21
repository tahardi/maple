import { z } from 'zod';
import { defaultRunner, type Runner } from '@main/app/preflight';
import type { VaultHit } from '@shared/types/vault/vaultHit';
import { anchorholdFailure } from './anchorholdFailure';

export const ANCHORHOLD_SEARCH_TIMEOUT_MS = 30_000;
export const SEARCH_LIMIT = 25;

const hitsSchema = z.array(
  z.object({
    vault: z.string(),
    path: z.string(),
    title: z.string(),
    heading: z.string(),
    snippet: z.string(),
  }),
);

function parse(stdout: string): z.infer<typeof hitsSchema> | null {
  try {
    const hits = hitsSchema.safeParse(JSON.parse(stdout));
    return hits.success ? hits.data : null;
  } catch {
    return null;
  }
}

export async function anchorholdSearch(query: string, run: Runner = defaultRunner): Promise<VaultHit[]> {
  const result = await run(
    'anchorhold',
    ['search', '--json', '-n', String(SEARCH_LIMIT), '--', query],
    undefined,
    ANCHORHOLD_SEARCH_TIMEOUT_MS,
  );
  if (result.code !== 0) {
    const why = anchorholdFailure(
      'search',
      result,
      (last) => last ?? `anchorhold exited with code ${String(result.code)}`,
    );
    throw new Error(`searching vaults: ${why}`);
  }
  const hits = parse(result.stdout);
  if (hits === null) {
    throw new Error('searching vaults: anchorhold search printed unreadable output');
  }
  return hits.map((hit) => ({
    path: `${hit.vault}/${hit.path}`,
    title: hit.title,
    heading: hit.heading,
    snippet: hit.snippet,
  }));
}
