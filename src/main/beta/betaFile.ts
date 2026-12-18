import { mkdir, open, readFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { BetaSession } from '@shared/types/beta/betaSession';
import { errorText } from '@shared/errors/errorText';
import { configDir } from '@main/app/config/config';
import { isMissing } from '@main/util/isMissing';

export type BetaFile = { version: 1; tabId: string | null; current: string | null; sessions: BetaSession[] };

const betaSchema = z.object({
  version: z.literal(1),
  tabId: z.string().nullable(),
  current: z.string().nullable(),
  sessions: z.array(z.object({ sessionId: z.string(), name: z.string(), startedAt: z.number() })),
});

export async function loadBeta(dir: string = configDir()): Promise<BetaFile> {
  const path = join(dir, 'beta.json');
  try {
    const file = betaSchema.parse(JSON.parse(await readFile(path, 'utf8')));
    return { ...file, sessions: file.sessions.toSorted((a, b) => b.startedAt - a.startedAt) };
  } catch (err) {
    if (isMissing(err)) {
      return { version: 1, tabId: null, current: null, sessions: [] };
    }
    throw new Error(`reading beta sessions: ${path}: ${errorText(err)}`, { cause: err });
  }
}

export async function saveBeta(beta: BetaFile, dir: string = configDir()): Promise<void> {
  const path = join(dir, 'beta.json');
  const tmp = `${path}.tmp`;
  await mkdir(dir, { recursive: true });
  const file = await open(tmp, 'w');
  try {
    await file.writeFile(JSON.stringify(beta, null, 2));
    await file.sync();
  } finally {
    await file.close();
  }
  await rename(tmp, path);
}
