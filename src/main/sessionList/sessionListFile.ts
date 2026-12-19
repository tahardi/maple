import { mkdir, open, readFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { SessionList } from '@shared/types/sessionList/sessionList';
import { errorText } from '@shared/errors/errorText';
import { configDir } from '@main/app/config/config';
import { isMissing } from '@main/util/isMissing';

export type SessionListFile = { version: 1 } & SessionList;

const fileSchema = z.object({
  version: z.literal(1),
  tabId: z.string().nullable().optional(),
  current: z.string().nullable(),
  sessions: z.array(
    z.object({
      sessionId: z.string(),
      name: z.string(),
      startedAt: z.number(),
      tabId: z.string().nullable().optional(),
      closedAt: z.number().nullable().optional(),
    }),
  ),
});

export const EMPTY_LIST: SessionListFile = { version: 1, current: null, sessions: [] };

export async function loadSessionList(name: string, dir: string = configDir()): Promise<SessionListFile> {
  const path = join(dir, name);
  try {
    const file = fileSchema.parse(JSON.parse(await readFile(path, 'utf8')));
    const legacyTab = file.tabId ?? null;
    const sessions = file.sessions.map((s) => {
      const legacy = s.tabId === undefined && s.sessionId === file.current ? legacyTab : null;
      return { ...s, tabId: s.tabId ?? legacy, closedAt: s.closedAt ?? null };
    });
    return { version: 1, current: file.current, sessions: sessions.toSorted((a, b) => b.startedAt - a.startedAt) };
  } catch (err) {
    if (isMissing(err)) {
      return EMPTY_LIST;
    }
    throw new Error(`reading sessions: ${path}: ${errorText(err)}`, { cause: err });
  }
}

export async function saveSessionList(name: string, list: SessionListFile, dir: string = configDir()): Promise<void> {
  const path = join(dir, name);
  const tmp = `${path}.tmp`;
  await mkdir(dir, { recursive: true });
  const file = await open(tmp, 'w');
  try {
    await file.writeFile(JSON.stringify(list, null, 2));
    await file.sync();
  } finally {
    await file.close();
  }
  await rename(tmp, path);
}
