import { constants } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { mkdir, open, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { errorText } from '@shared/errors/errorText';
import { snapshotsRoot } from './snapshots';

const SESSION_ID = /^[A-Za-z0-9_-]{1,64}$/;
const FLAGS = constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL | constants.O_NOFOLLOW;

// ponytail: one id on disk, so a write from a second concurrent VM session lands in the active session's folder and
// shows a wrong diff; per-connection session ids in the gateway are the upgrade path.
export async function setActiveSession(sessionId: string | null): Promise<void> {
  const path = join(snapshotsRoot(), 'session');

  if (sessionId === null) {
    await rm(path, { force: true });
    return;
  }

  if (!SESSION_ID.test(sessionId)) {
    throw new Error(`writing active session: bad session id ${sessionId}`);
  }

  const tmp = `${path}.${randomUUID()}.maple.tmp`;
  try {
    await mkdir(snapshotsRoot(), { recursive: true, mode: 0o700 });

    const handle = await open(tmp, FLAGS, 0o600);
    try {
      await handle.writeFile(`${sessionId}\n`);
      await handle.sync();
    } finally {
      await handle.close();
    }

    await rename(tmp, path);
  } catch (err) {
    await rm(tmp, { force: true }).catch(() => undefined);
    throw new Error(`writing active session: ${errorText(err)}`);
  }
}
