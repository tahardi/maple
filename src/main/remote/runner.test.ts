import type { ChildProcessWithoutNullStreams } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { homedir } from 'node:os';
import { PassThrough } from 'node:stream';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { RemoteConfig } from '@shared/types/config/remoteConfig';
import { collect, FOLLOW_MAX_LINE, FOLLOW_RESTART_MS, followLines, MAX_STDERR, vmHome } from './runner';

type FakeChild = EventEmitter & { stdout: PassThrough; stderr: PassThrough; stdin: PassThrough; kill: () => void };

function fakeChild(stdout: string | Buffer, code: number, stderr = ''): FakeChild {
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    stdin: new PassThrough(),
    kill: vi.fn(),
  });
  child.stdout.end(stdout);
  child.stderr.end(stderr);
  setImmediate(() => child.emit('close', code));
  return child;
}

function openChild(): FakeChild {
  return Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    stdin: new PassThrough(),
    kill: vi.fn(),
  });
}

function asChild(child: FakeChild): ChildProcessWithoutNullStreams {
  return child as unknown as ChildProcessWithoutNullStreams;
}

describe('collect', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test('returns stdout bytes, stderr text, and the exit code', async () => {
    // given
    const bytes = Buffer.from([0x61, 0x00, 0x62]);
    const child = fakeChild(bytes, 3, 'warn');
    // when
    const result = await collect(asChild(child), undefined, 1024);
    // then
    expect(result).toEqual({ stdout: bytes, stderr: 'warn', code: 3 });
  });

  test('writes input to stdin and closes it', async () => {
    // given
    const child = fakeChild('', 0);
    const chunks: Buffer[] = [];
    child.stdin.on('data', (chunk: Buffer) => chunks.push(chunk));
    // when
    await collect(asChild(child), 'hello', 1024);
    // then
    expect(Buffer.concat(chunks).toString('utf8')).toBe('hello');
    expect(child.stdin.writableEnded).toBe(true);
  });

  test.each([
    { errno: 'ENOENT', message: 'spawn x ENOENT', code: 127 },
    { errno: 'EACCES', message: 'spawn x EACCES', code: 1 },
  ])('maps a spawn $errno error to code $code', async ({ errno, message, code }) => {
    // given
    const child = openChild();
    setImmediate(() => child.emit('error', Object.assign(new Error(message), { code: errno })));
    // when
    const result = await collect(asChild(child), undefined, 1024);
    // then
    expect(result).toEqual({ stdout: Buffer.alloc(0), stderr: message, code });
  });

  test('maps a child killed by a signal to code 1', async () => {
    // given
    const child = openChild();
    child.stdout.end();
    child.stderr.end();
    setImmediate(() => child.emit('close', null));
    // when
    const result = await collect(asChild(child), undefined, 1024);
    // then
    expect(result.code).toBe(1);
  });

  test('never kills a child that finishes before the timeout', async () => {
    // given
    vi.useFakeTimers();
    const child = openChild();
    child.stdout.end('ok');
    child.stderr.end();
    // when
    setImmediate(() => child.emit('close', 0));
    const result = collect(asChild(child), undefined, 1024, 50);
    await vi.advanceTimersByTimeAsync(100);
    // then
    await expect(result).resolves.toEqual({ stdout: Buffer.from('ok'), stderr: '', code: 0 });
    expect(child.kill).not.toHaveBeenCalled();
  });

  test('rejects and kills the child when it runs past the timeout', async () => {
    // given
    vi.useFakeTimers();
    const child = openChild();
    // when
    const result = collect(asChild(child), undefined, 1024, 50);
    const checked = expect(result).rejects.toThrow('running command: timing out after 50ms');
    await vi.advanceTimersByTimeAsync(50);
    // then
    await checked;
    expect(child.kill).toHaveBeenCalled();
  });

  test('rejects and kills the child when stdout passes maxBuffer', async () => {
    // given
    const child = fakeChild('12345', 0);
    // when
    const result = collect(asChild(child), undefined, 4);
    // then
    await expect(result).rejects.toThrow('running command: output exceeds 4 bytes');
    expect(child.kill).toHaveBeenCalled();
  });

  test('rejects and kills the child when stderr passes its cap', async () => {
    // given
    const child = openChild();
    // when
    const result = collect(asChild(child), undefined, 1024);
    child.stderr.emit('data', Buffer.alloc(MAX_STDERR + 1, 'e'));
    // then
    await expect(result).rejects.toThrow(`running command: error output exceeds ${String(MAX_STDERR)} bytes`);
    expect(child.kill).toHaveBeenCalled();
  });
});

describe('followLines', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('emits whole lines across chunks', () => {
    // given
    const child = openChild();
    const lines: string[] = [];
    followLines(
      () => asChild(child),
      (line) => lines.push(line),
    );
    // when
    child.stdout.emit('data', Buffer.from('a\nb'));
    child.stdout.emit('data', Buffer.from('c\n'));
    // then
    expect(lines).toEqual(['a', 'bc']);
  });

  test('hands on an unfinished line once it passes the cap and drops the rest of it', () => {
    // given
    const child = openChild();
    const lines: string[] = [];
    followLines(
      () => asChild(child),
      (line) => lines.push(line),
    );
    // when
    child.stdout.emit('data', Buffer.from('x'.repeat(FOLLOW_MAX_LINE + 1)));
    child.stdout.emit('data', Buffer.from('yyy\nok\n'));
    // then
    expect(lines.map((line) => line.length)).toEqual([FOLLOW_MAX_LINE + 1, 2]);
    expect(lines[1]).toBe('ok');
  });

  test('drops a long line that runs over several chunks up to its newline', () => {
    // given
    const child = openChild();
    const lines: string[] = [];
    followLines(
      () => asChild(child),
      (line) => lines.push(line),
    );
    // when
    child.stdout.emit('data', Buffer.from('x'.repeat(FOLLOW_MAX_LINE + 1)));
    child.stdout.emit('data', Buffer.from('zzz'));
    child.stdout.emit('data', Buffer.from('z\nok\n'));
    // then
    expect(lines.slice(1)).toEqual(['ok']);
  });

  test('a restarted child starts clean after a long line is dropped', () => {
    // given
    const first = openChild();
    const second = openChild();
    const start = vi.fn().mockReturnValueOnce(asChild(first)).mockReturnValueOnce(asChild(second));
    const lines: string[] = [];
    followLines(start, (line) => lines.push(line));
    first.stdout.emit('data', Buffer.from('x'.repeat(FOLLOW_MAX_LINE + 1)));
    // when
    first.emit('close', 0);
    vi.advanceTimersByTime(5000);
    second.stdout.emit('data', Buffer.from('ok\n'));
    // then
    expect(lines.slice(1)).toEqual(['ok']);
  });

  test('restarts 5 seconds after the child closes', () => {
    // given
    const start = vi.fn(() => asChild(openChild()));
    followLines(start, () => undefined);
    const first = start.mock.results[0].value as EventEmitter;
    // when
    first.emit('close', 0);
    vi.advanceTimersByTime(5000);
    // then
    expect(start).toHaveBeenCalledTimes(2);
  });

  test('retries 5 seconds after a start that gives no child', () => {
    // given
    const child = openChild();
    const start = vi.fn<() => ChildProcessWithoutNullStreams | null>().mockReturnValueOnce(null);
    start.mockReturnValueOnce(asChild(child));
    const lines: string[] = [];
    followLines(start, (line) => lines.push(line));
    // when
    vi.advanceTimersByTime(FOLLOW_RESTART_MS);
    child.stdout.emit('data', Buffer.from('ok\n'));
    // then
    expect(start).toHaveBeenCalledTimes(2);
    expect(lines).toEqual(['ok']);
  });

  test('stop ends the retry after a start that gives no child', () => {
    // given
    const start = vi.fn<() => ChildProcessWithoutNullStreams | null>(() => null);
    const stop = followLines(start, () => undefined);
    // when
    stop();
    vi.advanceTimersByTime(FOLLOW_RESTART_MS * 2);
    // then
    expect(start).toHaveBeenCalledTimes(1);
  });

  test('stop kills the child and never restarts', () => {
    // given
    const child = openChild();
    const start = vi.fn(() => asChild(child));
    const stop = followLines(start, () => undefined);
    // when
    stop();
    child.emit('close', null);
    vi.advanceTimersByTime(10_000);
    // then
    expect(child.kill).toHaveBeenCalled();
    expect(start).toHaveBeenCalledTimes(1);
  });
});

describe('vmHome', () => {
  const remote: RemoteConfig = {
    host: '192.168.150.10',
    user: 'root',
    keyPath: '/k/id',
    knownHostsPath: '/k/known_hosts',
    vaultSocket: null,
  };

  test.each([
    { name: 'the desktop home without remote', remote: null, want: homedir() },
    { name: '/home/<user> with remote', remote: { ...remote, user: 'dev' }, want: '/home/dev' },
  ])('is $name', ({ remote, want }) => {
    // given
    const config = remote;
    // when
    const home = vmHome(config);
    // then
    expect(home).toBe(want);
  });
});
