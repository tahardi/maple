import { afterEach, describe, expect, test, vi } from 'vitest';
import { LINK_DOWN } from '@main/remote/sshRunner';
import { fakeRunner } from '@main/testing/fakeRunner';
import { LOAD_COMMAND, parseLoad, VmLoad } from './VmLoad';

const good = '0.52 0.47 0.44 1/512 123\n8\nMemAvailable:   12582912 kB\n';
const goodLoad = { loadAverage: 0.52, cores: 8, freeBytes: 12582912 * 1024 };

function logger() {
  return { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
}

describe('parseLoad', () => {
  test.each([
    { name: 'a good reading', stdout: good, expected: goodLoad },
    { name: 'empty output', stdout: '', expected: null },
    { name: 'a missing memory line', stdout: '0.5 0.4 0.3 1/2 3\n8\n', expected: null },
    { name: 'an empty core count line', stdout: '0.5 0.4 0.3 1/2 3\n\nMemAvailable: 1 kB\n', expected: null },
    { name: 'a load average that is not a number', stdout: 'x y z\n8\nMemAvailable: 1 kB\n', expected: null },
  ])('parses $name', ({ stdout, expected }) => {
    // when
    const load = parseLoad(stdout);

    // then
    expect(load).toEqual(expected);
  });
});

describe('VmLoad', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test('current reports a busy VM before the first reading', () => {
    // given
    const vmLoad = new VmLoad({ runner: fakeRunner() });

    // when
    const load = vmLoad.current();

    // then
    expect(load).toEqual({ loadAverage: Infinity, cores: 1, freeBytes: 0 });
  });

  test('read asks the VM for its load, core count and free memory', async () => {
    // given
    const exec = vi.fn().mockResolvedValue({ stdout: good, stderr: '', code: 0 });
    const vmLoad = new VmLoad({ runner: fakeRunner({ exec }) });

    // when
    await vmLoad.read();

    // then
    expect(exec).toHaveBeenCalledWith(['sh', '-c', 'cat /proc/loadavg; nproc; grep ^MemAvailable /proc/meminfo']);
    expect(LOAD_COMMAND).toEqual(exec.mock.calls[0]?.[0]);
    expect(vmLoad.current()).toEqual(goodLoad);
  });

  test('a read keeps the last reading when the link is down', async () => {
    // given
    const log = logger();
    const exec = vi.fn().mockRejectedValue(new Error(LINK_DOWN));
    const vmLoad = new VmLoad({ runner: fakeRunner({ exec }), logger: log });

    // when
    await vmLoad.read();

    // then
    expect(vmLoad.current()).toEqual({ loadAverage: Infinity, cores: 1, freeBytes: 0 });
    expect(log.warn).toHaveBeenCalledTimes(1);
    expect(log.warn).toHaveBeenCalledWith('remote', 'failed', { operation: 'vmLoad', error: LINK_DOWN });
  });

  test('a failed read keeps the last reading and logs a warning', async () => {
    // given
    const log = logger();
    const exec = vi
      .fn()
      .mockResolvedValueOnce({ stdout: good, stderr: '', code: 0 })
      .mockRejectedValueOnce(new Error('link down'));
    const vmLoad = new VmLoad({ runner: fakeRunner({ exec }), logger: log });
    await vmLoad.read();

    // when
    await vmLoad.read();

    // then
    expect(vmLoad.current()).toEqual(goodLoad);
    expect(log.warn).toHaveBeenCalledWith('remote', 'failed', expect.objectContaining({ operation: 'vmLoad' }));
  });

  test('an unparseable reading keeps the last reading and logs a warning', async () => {
    // given
    const log = logger();
    const exec = vi
      .fn()
      .mockResolvedValueOnce({ stdout: good, stderr: '', code: 0 })
      .mockResolvedValueOnce({ stdout: '', stderr: 'nproc: not found\n', code: 127 });
    const vmLoad = new VmLoad({ runner: fakeRunner({ exec }), logger: log });
    await vmLoad.read();

    // when
    await vmLoad.read();

    // then
    expect(vmLoad.current()).toEqual(goodLoad);
    expect(log.warn).toHaveBeenCalledWith('remote', 'failed', {
      operation: 'vmLoad',
      error: 'parsing VM load: exit code 127: nproc: not found',
    });
  });

  test('read skips while an earlier read is still running', async () => {
    // given
    let finish: (value: { stdout: string; stderr: string; code: number }) => void = () => undefined;
    const exec = vi.fn(
      () =>
        new Promise<{ stdout: string; stderr: string; code: number }>((resolve) => {
          finish = resolve;
        }),
    );
    const vmLoad = new VmLoad({ runner: fakeRunner({ exec }) });
    const first = vmLoad.read();

    // when
    await vmLoad.read();
    finish({ stdout: good, stderr: '', code: 0 });
    await first;

    // then
    expect(exec).toHaveBeenCalledTimes(1);
    expect(vmLoad.current()).toEqual(goodLoad);
  });

  test('read runs again after a failed read', async () => {
    // given
    const exec = vi
      .fn()
      .mockRejectedValueOnce(new Error('link down'))
      .mockResolvedValueOnce({ stdout: good, stderr: '', code: 0 });
    const vmLoad = new VmLoad({ runner: fakeRunner({ exec }), logger: logger() });
    await vmLoad.read();

    // when
    await vmLoad.read();

    // then
    expect(exec).toHaveBeenCalledTimes(2);
    expect(vmLoad.current()).toEqual(goodLoad);
  });

  test('start polls every fifteen seconds until it is stopped', async () => {
    // given
    vi.useFakeTimers();
    const exec = vi.fn().mockResolvedValue({ stdout: good, stderr: '', code: 0 });
    const vmLoad = new VmLoad({ runner: fakeRunner({ exec }) });

    // when
    const stop = vmLoad.start();
    await vi.advanceTimersByTimeAsync(30_000);
    stop();
    await vi.advanceTimersByTimeAsync(30_000);

    // then
    expect(exec).toHaveBeenCalledTimes(3);
  });
});
