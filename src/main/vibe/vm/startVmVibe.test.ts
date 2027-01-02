import { describe, expect, test, vi } from 'vitest';
import type { Runner } from '@main/remote/runner';
import { startVmVibe } from './startVmVibe';

const TARGET = { execPath: '/v/node_modules/electron/dist/electron', args: ['/v', '--ozone-platform=x11'] };

describe('startVmVibe', () => {
  test('starts electron detached on the VM display with a local runner and a log', async () => {
    // given
    const exec = vi.fn(() => Promise.resolve({ stdout: '', stderr: '', code: 0 }));
    // when
    await startVmVibe({ exec } as unknown as Runner, TARGET, '/home/dev');
    // then
    expect(exec).toHaveBeenCalledWith([
      'sh',
      '-c',
      expect.stringContaining('setsid -f "$@"'),
      'sh',
      '/home/dev/.local/state/maple/vibe.log',
      'env',
      'DISPLAY=:1',
      'MAPLE_LOCAL_RUNNER=1',
      'MAPLE_CONFIG_DIR=/home/dev/.config/maple',
      TARGET.execPath,
      ...TARGET.args,
    ]);
  });

  test('throws on a failed start', async () => {
    // given
    const exec = vi.fn(() => Promise.resolve({ stdout: '', stderr: 'no electron\n', code: 127 }));
    // when
    const got = startVmVibe({ exec } as unknown as Runner, TARGET, '/home/dev');
    // then
    await expect(got).rejects.toThrow('starting Vibemode in the VM: no electron');
  });
});
