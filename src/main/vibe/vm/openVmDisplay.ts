import { spawn as childSpawn } from 'node:child_process';
import { mkdir, open, readFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export const DISPLAY_READY = 'xena: display ready';
const POLL_MS = 200;
const WAIT_MS = 60_000;

export async function openVmDisplay(
  log: string,
  spawn: typeof childSpawn = childSpawn,
  wait: (ms: number) => Promise<unknown> = sleep,
  now: () => number = Date.now,
): Promise<void> {
  await mkdir(dirname(log), { recursive: true });
  const file = await open(log, 'w');
  const child = spawn('xena', ['display'], { detached: true, stdio: ['ignore', file.fd, file.fd] });
  await file.close();
  const state = { exited: false };
  child.on('error', () => {
    state.exited = true;
  });
  child.on('exit', () => {
    state.exited = true;
  });
  child.unref();
  const end = now() + WAIT_MS;
  for (;;) {
    const done = state.exited;
    const text = await readFile(log, 'utf8');
    if (text.includes(DISPLAY_READY)) {
      return;
    }
    if (done || now() >= end) {
      const last = text.trim().split('\n').pop() ?? '';
      throw new Error(`opening the VM viewer: ${last || 'no output'}; run xena display`);
    }
    await wait(POLL_MS);
  }
}
