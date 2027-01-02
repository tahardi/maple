import { EventEmitter } from 'node:events';
import { appendFile, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { spawn as childSpawn } from 'node:child_process';
import { describe, expect, test, vi } from 'vitest';
import { DISPLAY_READY, openVmDisplay } from './openVmDisplay';

async function setup() {
  const log = join(await mkdtemp(join(tmpdir(), 'vm-display-')), 'state/vm-display.log');
  const child = Object.assign(new EventEmitter(), { unref: vi.fn() });
  const spawn = vi.fn(() => child) as unknown as typeof childSpawn;
  return { log, child, spawn };
}

describe('openVmDisplay', () => {
  test('resolves once the log says the display is ready, with xena display detached', async () => {
    // given
    const { log, child, spawn } = await setup();
    const wait = vi.fn(() => appendFile(log, `touch your key\n${DISPLAY_READY}\n`));
    // when
    await openVmDisplay(log, spawn, wait);
    // then
    expect(spawn).toHaveBeenCalledWith('xena', ['display'], expect.objectContaining({ detached: true }));
    expect(child.unref).toHaveBeenCalled();
  });

  test('rejects with the last log line when xena display exits first', async () => {
    // given
    const { log, child, spawn } = await setup();
    const wait = vi.fn(async () => {
      await appendFile(log, 'touch your key\ntouch timed out\n');
      child.emit('exit', 1);
    });
    // when
    const got = openVmDisplay(log, spawn, wait);
    // then
    await expect(got).rejects.toThrow('opening the VM viewer: touch timed out; run xena display');
  });

  test('rejects after 60 seconds without the ready line', async () => {
    // given
    const { log, spawn } = await setup();
    let clock = 0;
    const wait = vi.fn(() => {
      clock += 30_000;
      return Promise.resolve();
    });
    // when
    const got = openVmDisplay(log, spawn, wait, () => clock);
    // then
    await expect(got).rejects.toThrow('opening the VM viewer: no output; run xena display');
  });
});
