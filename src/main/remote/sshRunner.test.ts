import type { ChildProcessWithoutNullStreams, spawn as childSpawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import type { connect as netConnect, Socket } from 'node:net';
import { homedir } from 'node:os';
import { PassThrough } from 'node:stream';
import type { IPty, spawn as ptySpawn } from 'node-pty';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { RemoteConfig } from '@shared/types/config/remoteConfig';
import { FOLLOW_RESTART_MS } from './runner';
import {
  BACKOFF_MS,
  backoffMs,
  LINK_CHECK_MS,
  LINK_DOWN,
  REACHABLE_TIMEOUT_MS,
  SSH_FAILED,
  SshRunner,
} from './sshRunner';

type FakeChild = EventEmitter & { stdout: PassThrough; stderr: PassThrough; stdin: PassThrough; kill: () => void };

const remote: RemoteConfig = {
  host: '192.168.150.10',
  user: 'dev',
  keyPath: '/k/id',
  knownHostsPath: '/k/known_hosts',
  vaultSocket: '/state/vault.sock',
};

const configDir = '/cfg';

const TARGET = 'dev@192.168.150.10';

const BASE = [
  '-F',
  'none',
  '-i',
  '/k/id',
  '-o',
  'IdentitiesOnly=yes',
  '-o',
  'UserKnownHostsFile=/k/known_hosts',
  '-o',
  'StrictHostKeyChecking=yes',
  '-o',
  'ControlMaster=auto',
  '-o',
  'ControlPath=/run/u/maple-ssh-%C',
  '-o',
  'ControlPersist=4h',
  '-o',
  'ForwardX11=no',
  '-o',
  'ForwardAgent=no',
  '-o',
  'ServerAliveInterval=15',
  '-o',
  'ServerAliveCountMax=3',
];

beforeEach(() => {
  vi.stubEnv('XDG_RUNTIME_DIR', '/run/u');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

function fakeChild(stdout: string | Buffer, code: number, stderr = ''): FakeChild {
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    stdin: new PassThrough(),
    kill: vi.fn(),
  });
  child.stdout.end(stdout);
  child.stderr.end(stderr);
  const closeOnListen = (event: string): void => {
    if (event === 'close') {
      child.off('newListener', closeOnListen);
      setImmediate(() => child.emit('close', code));
    }
  };
  child.on('newListener', closeOnListen);
  return child;
}

function fakeSpawn(...children: FakeChild[]): typeof childSpawn {
  const spawn = vi.fn<() => ChildProcessWithoutNullStreams>();
  for (const child of children) {
    spawn.mockReturnValueOnce(child as unknown as ChildProcessWithoutNullStreams);
  }
  return spawn as unknown as typeof childSpawn;
}

const ptyOpts = { cwd: '/home/dev/x', env: {}, cols: 120, rows: 40 };

function live(): FakeChild {
  return fakeChild('', 0);
}

function connectedSocket(): typeof netConnect {
  return vi.fn(() => {
    const socket = fakeSocket();
    setImmediate(() => socket.emit('connect'));
    return socket;
  }) as unknown as typeof netConnect;
}

function runner(
  spawn: typeof childSpawn,
  config: RemoteConfig = remote,
  connect: typeof netConnect = connectedSocket(),
): SshRunner {
  const spawnPty = vi.fn<typeof ptySpawn>();
  return new SshRunner(config, configDir, { spawn, spawnPty, connect });
}

describe('SshRunner', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test('exec runs the quoted command over the master connection', async () => {
    // given
    const spawn = fakeSpawn(live(), fakeChild('clean', 0, 'note'));
    // when
    const result = await runner(spawn).exec(['git', 'status'], { cwd: '/home/dev/x' });
    // then
    expect(spawn).toHaveBeenCalledWith('ssh', [...BASE, TARGET, '--', "cd '/home/dev/x' && exec 'git' 'status'"]);
    expect(result).toEqual({ stdout: 'clean', stderr: 'note', code: 0 });
  });

  test('exec pipes input to the remote command', async () => {
    // given
    const child = fakeChild('', 0);
    const chunks: Buffer[] = [];
    child.stdin.on('data', (chunk: Buffer) => {
      chunks.push(chunk);
    });
    const spawn = fakeSpawn(live(), child);
    // when
    await runner(spawn).exec(['cat'], { input: 'x' });
    // then
    expect(Buffer.concat(chunks).toString('utf8')).toBe('x');
    expect(child.stdin.writableEnded).toBe(true);
  });

  test('exec stops the remote command at its timeout', async () => {
    // given
    vi.useFakeTimers();
    const child = openChild();
    // when
    const result = runner(fakeSpawn(live(), child)).exec(['git', 'fetch'], { timeout: 50 });
    const checked = expect(result).rejects.toThrow('running command: timing out after 50ms');
    await vi.advanceTimersByTimeAsync(50);
    // then
    await checked;
    expect(child.kill).toHaveBeenCalled();
  });

  test('exec passes ssh failures through as code 255', async () => {
    // given
    const spawn = fakeSpawn(live(), fakeChild('', 255, 'Connection refused'));
    // when
    const result = await runner(spawn).exec(['git', 'status']);
    // then
    expect(result).toEqual({ stdout: '', stderr: 'Connection refused', code: 255 });
  });

  test('readFile returns raw bytes', async () => {
    // given
    const spawn = fakeSpawn(live(), fakeChild(Buffer.from([0, 1, 2]), 0));
    // when
    const bytes = await runner(spawn).readFile('/home/dev/f');
    // then
    expect(spawn).toHaveBeenCalledWith('ssh', [...BASE, TARGET, '--', "exec 'cat' '--' '/home/dev/f'"]);
    expect(bytes).toEqual(Buffer.from([0, 1, 2]));
  });

  test('readFile throws ENOENT when the file is missing', async () => {
    // given
    const spawn = fakeSpawn(live(), fakeChild('', 1, 'cat: /home/dev/f: No such file or directory\n'));
    // when
    const result = runner(spawn).readFile('/home/dev/f');
    // then
    await expect(result).rejects.toMatchObject({
      code: 'ENOENT',
      message: 'reading /home/dev/f: cat: /home/dev/f: No such file or directory',
    });
  });

  test('readFile throws the stderr for any other failure', async () => {
    // given
    const spawn = fakeSpawn(live(), fakeChild('', 1, 'cat: /home/dev/f: Permission denied\n'));
    // when
    const result = runner(spawn).readFile('/home/dev/f');
    // then
    await expect(result).rejects.toThrow('reading /home/dev/f: cat: /home/dev/f: Permission denied');
  });

  test('spawnPty sends env values through the ssh environment, never the command line', () => {
    // given
    const spawnPty = vi.fn<typeof ptySpawn>(() => ({}) as IPty);
    const ssh = new SshRunner(remote, configDir, { spawn: fakeSpawn(), spawnPty, connect: connectedSocket() });
    const env = { MAPLE_TAB_ID: 't1', JIRA_API_TOKEN: 'secret-token' };
    // when
    ssh.spawnPty(['tmux', 'new-session'], { cwd: '/home/dev/x', env, cols: 120, rows: 40 });
    // then
    expect(spawnPty).toHaveBeenCalledWith(
      'ssh',
      [
        ...BASE,
        '-o',
        'SendEnv=MAPLE_TAB_ID',
        '-o',
        'SendEnv=JIRA_API_TOKEN',
        '-t',
        TARGET,
        '--',
        "cd '/home/dev/x' && exec 'tmux' 'new-session'",
      ],
      {
        name: 'xterm-256color',
        cols: 120,
        rows: 40,
        cwd: homedir(),
        env: expect.objectContaining({ ...env, TERM: 'xterm-256color' }) as unknown,
      },
    );
    expect(JSON.stringify(spawnPty.mock.calls[0][1])).not.toContain('secret-token');
  });

  test('follow tails the VM file from its end', async () => {
    // given
    const spawn = fakeSpawn(fakeChild('one\ntwo\n', 0));
    const lines: string[] = [];
    // when
    const stop = runner(spawn).follow('/home/dev/.xena/hooks.jsonl', (line) => {
      lines.push(line);
    });
    // then
    try {
      expect(spawn).toHaveBeenCalledWith('ssh', [
        ...BASE,
        TARGET,
        '--',
        "exec 'tail' '-n' '0' '-F' '--' '/home/dev/.xena/hooks.jsonl'",
      ]);
      await vi.waitFor(() => {
        expect(lines).toEqual(['one', 'two']);
      });
    } finally {
      stop();
    }
  });

  test('stop closes the shared connection', async () => {
    // given
    const spawn = fakeSpawn(fakeChild('', 0));
    // when
    await runner(spawn).stop();
    // then
    expect(spawn).toHaveBeenCalledWith('ssh', [...BASE, '-O', 'exit', TARGET]);
  });

  test('stop resolves when the connection is already gone', async () => {
    // given
    const spawn = fakeSpawn(fakeChild('', 255, 'Control socket connect: No such file or directory'));
    // when
    const stopping = runner(spawn).stop();
    // then
    await expect(stopping).resolves.toBeUndefined();
  });

  test('stop gives up when the VM never answers', async () => {
    // given
    vi.useFakeTimers();
    const child = openChild();
    // when
    const stopping = runner(fakeSpawn(child)).stop();
    const checked = expect(stopping).rejects.toThrow(`running command: timing out after ${String(LINK_CHECK_MS)}ms`);
    await vi.advanceTimersByTimeAsync(LINK_CHECK_MS);
    // then
    await checked;
    expect(child.kill).toHaveBeenCalled();
  });
});

describe('SshRunner.start', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test.each([
    {
      name: 'with a vault socket',
      vaultSocket: '/state/vault.sock',
      forward: ['-R', '/home/dev/.xena/vault.sock:/state/vault.sock'],
    },
    { name: 'without a vault socket', vaultSocket: null, forward: [] },
  ])('starts the master $name', async ({ vaultSocket, forward }) => {
    // given
    const spawn = fakeSpawn(fakeChild('', 0));
    // when
    await runner(spawn, { ...remote, vaultSocket }).start();
    // then
    expect(spawn).toHaveBeenCalledWith('ssh', [
      ...BASE,
      '-f',
      '-N',
      '-o',
      'ExitOnForwardFailure=yes',
      '-o',
      'ConnectTimeout=10',
      ...forward,
      TARGET,
    ]);
  });

  test('rejects with the ssh error when the master fails', async () => {
    // given
    const spawn = fakeSpawn(fakeChild('', 255, 'Host key verification failed.\n'));
    // when
    const result = runner(spawn).start();
    // then
    await expect(result).rejects.toThrow('starting ssh master: Host key verification failed.');
  });

  test('gives up after 60 seconds without a touch', async () => {
    // given
    vi.useFakeTimers();
    const child = openChild();
    const ssh = runner(fakeSpawn(child));
    let settled = false;
    // when
    const result = ssh.start().finally(() => {
      settled = true;
    });
    const checked = expect(result).rejects.toThrow(
      'starting ssh master: timing out after 60s waiting for the VM or a YubiKey touch',
    );
    await vi.advanceTimersByTimeAsync(30_000);
    const settledAt30 = settled;
    await vi.advanceTimersByTimeAsync(30_000);
    // then
    await checked;
    expect(settledAt30).toBe(false);
    expect(child.kill).toHaveBeenCalled();
  });
});

describe('SshRunner.check', () => {
  test.each([
    { code: 0, want: true },
    { code: 255, want: false },
  ])('is $want when ssh exits $code', async ({ code, want }) => {
    // given
    const spawn = fakeSpawn(fakeChild('', code));
    // when
    const alive = await runner(spawn).check();
    // then
    expect(spawn).toHaveBeenCalledWith('ssh', [...BASE, '-O', 'check', TARGET]);
    expect(alive).toBe(want);
  });
});

describe('SshRunner link gate', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test.each([
    { name: 'exec', call: (ssh: SshRunner) => ssh.exec(['git', 'status']) },
    { name: 'readFile', call: (ssh: SshRunner) => ssh.readFile('/home/dev/f') },
  ])('$name fails fast while the master is down', async ({ call }) => {
    // given
    const spawn = fakeSpawn(fakeChild('', 255));
    // when
    const result = call(runner(spawn));
    // then
    await expect(result).rejects.toThrow(LINK_DOWN);
    expect(spawn).toHaveBeenCalledTimes(1);
    expect(spawn).toHaveBeenCalledWith('ssh', [...BASE, '-O', 'check', TARGET]);
  });

  test('shares one master check between calls that overlap', async () => {
    // given
    const spawn = fakeSpawn(fakeChild('', 0), fakeChild('a', 0), fakeChild('b', 0));
    const ssh = runner(spawn);
    // when
    const first = ssh.exec(['echo', 'a']);
    const second = ssh.exec(['echo', 'b']);
    await Promise.all([first, second]);
    // then
    const calls = vi.mocked(spawn).mock.calls as unknown as [string, string[]][];
    expect(spawn).toHaveBeenCalledTimes(3);
    expect(calls.filter(([, args]) => args.includes('-O'))).toHaveLength(1);
  });

  test('runs the command again once the master is back', async () => {
    // given
    const spawn = fakeSpawn(fakeChild('', 255), fakeChild('', 0), fakeChild('clean', 0));
    const ssh = runner(spawn);
    // when
    const first = ssh.exec(['git', 'status']);
    await expect(first).rejects.toThrow(LINK_DOWN);
    const second = await ssh.exec(['git', 'status']);
    // then
    expect(second).toEqual({ stdout: 'clean', stderr: '', code: 0 });
  });

  test('spawnPty refuses while the last check failed', async () => {
    // given
    const spawnPty = vi.fn<typeof ptySpawn>(() => ({}) as IPty);
    const ssh = new SshRunner(remote, configDir, {
      spawn: fakeSpawn(fakeChild('', 255)),
      spawnPty,
      connect: connectedSocket(),
    });
    await expect(ssh.exec(['true'])).rejects.toThrow(LINK_DOWN);
    // when
    const open = (): IPty =>
      ssh.spawnPty(['tmux', 'new-session'], { cwd: '/home/dev/x', env: {}, cols: 120, rows: 40 });
    // then
    expect(open).toThrow(LINK_DOWN);
    expect(spawnPty).not.toHaveBeenCalled();
  });

  test('follow skips the spawn while the last check failed and retries', async () => {
    // given
    vi.useFakeTimers();
    const spawn = fakeSpawn(fakeChild('', 255));
    const ssh = runner(spawn);
    const checked = expect(ssh.exec(['true'])).rejects.toThrow(LINK_DOWN);
    await vi.advanceTimersByTimeAsync(0);
    await checked;
    const onLine = vi.fn();
    // when
    let stop: () => void = () => undefined;
    const follow = (): void => {
      stop = ssh.follow('/home/dev/.xena/hooks.jsonl', onLine);
    };
    // then
    expect(follow).not.toThrow();
    expect(spawn).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(FOLLOW_RESTART_MS);
    expect(spawn).toHaveBeenCalledTimes(1);
    stop();
  });

  test('follow closes the gate when its ssh loses the link', async () => {
    // given
    vi.useFakeTimers();
    const spawnPty = vi.fn<typeof ptySpawn>(() => ({}) as IPty);
    const spawn = fakeSpawn(fakeChild('', SSH_FAILED), fakeChild('', SSH_FAILED));
    const ssh = new SshRunner(remote, configDir, { spawn, spawnPty, connect: connectedSocket() });
    // when
    const stop = ssh.follow('/home/dev/.xena/hooks.jsonl', () => undefined);
    await vi.advanceTimersByTimeAsync(FOLLOW_RESTART_MS * 2);
    stop();
    // then
    expect(spawn).toHaveBeenCalledTimes(2);
    expect(spawn).toHaveBeenLastCalledWith('ssh', [...BASE, '-O', 'check', TARGET]);
    expect(() => ssh.spawnPty(['tmux', 'new-session'], ptyOpts)).toThrow(LINK_DOWN);
    expect(spawnPty).not.toHaveBeenCalled();
  });

  test('follow keeps the gate open when its command exits 255 over a live master', async () => {
    // given
    vi.useFakeTimers();
    const spawnPty = vi.fn<typeof ptySpawn>(() => ({}) as IPty);
    const spawn = fakeSpawn(fakeChild('', SSH_FAILED), live(), openChild());
    const ssh = new SshRunner(remote, configDir, { spawn, spawnPty, connect: connectedSocket() });
    // when
    const stop = ssh.follow('/home/dev/.xena/hooks.jsonl', () => undefined);
    await vi.advanceTimersByTimeAsync(FOLLOW_RESTART_MS);
    stop();
    ssh.spawnPty(['tmux', 'new-session'], ptyOpts);
    // then
    expect(spawn).toHaveBeenCalledTimes(3);
    expect(spawnPty).toHaveBeenCalledTimes(1);
  });

  test.each([{ code: 0 }, { code: 1 }])('follow keeps the gate open when its ssh exits $code', async ({ code }) => {
    // given
    vi.useFakeTimers();
    const spawnPty = vi.fn<typeof ptySpawn>(() => ({}) as IPty);
    const spawn = fakeSpawn(fakeChild('', code), openChild());
    const ssh = new SshRunner(remote, configDir, { spawn, spawnPty, connect: connectedSocket() });
    // when
    const stop = ssh.follow('/home/dev/.xena/hooks.jsonl', () => undefined);
    await vi.advanceTimersByTimeAsync(FOLLOW_RESTART_MS);
    stop();
    ssh.spawnPty(['tmux', 'new-session'], ptyOpts);
    // then
    expect(spawn).toHaveBeenCalledTimes(2);
    expect(spawnPty).toHaveBeenCalledTimes(1);
  });

  test('a hung master check closes the gate', async () => {
    // given
    vi.useFakeTimers();
    const check = openChild();
    const ssh = runner(fakeSpawn(check));
    // when
    const result = ssh.exec(['git', 'status']);
    const checked = expect(result).rejects.toThrow(LINK_DOWN);
    await vi.advanceTimersByTimeAsync(LINK_CHECK_MS);
    // then
    await checked;
    expect(check.kill).toHaveBeenCalled();
    expect(() => ssh.spawnPty(['tmux', 'new-session'], { cwd: '/home/dev/x', env: {}, cols: 120, rows: 40 })).toThrow(
      LINK_DOWN,
    );
  });

  test('onLink reports each change of the link once', async () => {
    // given
    const spawn = fakeSpawn(live(), live(), fakeChild('', 255), fakeChild('', 255), live(), live());
    const ssh = runner(spawn);
    const listener = vi.fn();
    ssh.onLink(listener);
    // when
    await ssh.exec(['true']);
    await expect(ssh.exec(['true'])).rejects.toThrow(LINK_DOWN);
    await expect(ssh.exec(['true'])).rejects.toThrow(LINK_DOWN);
    await ssh.exec(['true']);
    // then
    expect(listener.mock.calls).toEqual([[false], [true]]);
  });

  test('onLink reports a hung master check as down', async () => {
    // given
    vi.useFakeTimers();
    const ssh = runner(fakeSpawn(openChild()));
    const listener = vi.fn();
    ssh.onLink(listener);
    // when
    const checked = expect(ssh.exec(['git', 'status'])).rejects.toThrow(LINK_DOWN);
    await vi.advanceTimersByTimeAsync(LINK_CHECK_MS);
    await checked;
    // then
    expect(listener.mock.calls).toEqual([[false]]);
  });

  test('a successful reconnect opens the gate again', async () => {
    // given
    const spawnPty = vi.fn<typeof ptySpawn>(() => ({}) as IPty);
    const ssh = new SshRunner(remote, configDir, {
      spawn: fakeSpawn(fakeChild('', 255), fakeChild('', 255), fakeChild('', 0)),
      spawnPty,
      connect: connectedSocket(),
    });
    await expect(ssh.exec(['true'])).rejects.toThrow(LINK_DOWN);
    const h = hooks();
    // when
    const restarted = await ssh.connect(h);
    ssh.spawnPty(['tmux', 'new-session'], { cwd: '/home/dev/x', env: {}, cols: 120, rows: 40 });
    // then
    expect(restarted).toBe(true);
    expect(h.touch).toHaveBeenCalledTimes(1);
    expect(spawnPty).toHaveBeenCalledTimes(1);
  });

  test('onLink reports up when a reconnect restarts the master', async () => {
    // given
    const ssh = runner(fakeSpawn(fakeChild('', 255), fakeChild('', 255), fakeChild('', 0)));
    await expect(ssh.exec(['true'])).rejects.toThrow(LINK_DOWN);
    const listener = vi.fn();
    ssh.onLink(listener);
    // when
    await ssh.connect(hooks());
    // then
    expect(listener.mock.calls).toEqual([[true]]);
  });

  test('onLink stays down when a reconnect fails to start the master', async () => {
    // given
    const ssh = runner(fakeSpawn(fakeChild('', 255), fakeChild('', 255, 'no touch')));
    const listener = vi.fn();
    ssh.onLink(listener);
    // when
    const connecting = ssh.connect(hooks());
    // then
    await expect(connecting).rejects.toThrow('starting ssh master: no touch');
    expect(listener.mock.calls).toEqual([[false]]);
  });

  test('onLink reports down once when a follow loses the link', async () => {
    // given
    vi.useFakeTimers();
    const ssh = runner(fakeSpawn(fakeChild('', SSH_FAILED), fakeChild('', SSH_FAILED)));
    const listener = vi.fn();
    ssh.onLink(listener);
    // when
    const stop = ssh.follow('/home/dev/.xena/hooks.jsonl', () => undefined);
    await vi.advanceTimersByTimeAsync(FOLLOW_RESTART_MS * 3);
    stop();
    // then
    expect(listener.mock.calls).toEqual([[false]]);
  });
});

function openChild(): FakeChild {
  return Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    stdin: new PassThrough(),
    kill: vi.fn(),
  });
}

type FakeSocket = EventEmitter & { setTimeout: (ms: number) => void; destroy: () => void; end: () => void };

function fakeSocket(): FakeSocket {
  const socket = new EventEmitter();
  return Object.assign(socket, {
    setTimeout: vi.fn((ms: number) => {
      setTimeout(() => socket.emit('timeout'), ms);
    }),
    destroy: vi.fn(),
    end: vi.fn(),
  });
}

function probe(socket: FakeSocket): typeof netConnect {
  return vi.fn(() => socket as unknown as Socket);
}

describe('SshRunner.reachable', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test('is true when the VM answers on port 22', async () => {
    // given
    const socket = fakeSocket();
    const connect = probe(socket);
    const ssh = runner(fakeSpawn(), remote, connect);

    // when
    const result = ssh.reachable();
    socket.emit('connect');

    // then
    await expect(result).resolves.toBe(true);
    expect(connect).toHaveBeenCalledWith({ host: '192.168.150.10', port: 22 });
    expect(socket.destroy).toHaveBeenCalled();
  });

  test('is false when the connect errors', async () => {
    // given
    const socket = fakeSocket();
    const ssh = runner(fakeSpawn(), remote, probe(socket));

    // when
    const result = ssh.reachable();
    socket.emit('error', Object.assign(new Error('connect ECONNREFUSED'), { code: 'ECONNREFUSED' }));

    // then
    await expect(result).resolves.toBe(false);
    expect(socket.destroy).toHaveBeenCalled();
  });

  test('is false when the connect never answers', async () => {
    // given
    vi.useFakeTimers();
    const socket = fakeSocket();
    const ssh = runner(fakeSpawn(), remote, probe(socket));

    // when
    const result = ssh.reachable();
    await vi.advanceTimersByTimeAsync(REACHABLE_TIMEOUT_MS + 1);

    // then
    await expect(result).resolves.toBe(false);
    expect(socket.destroy).toHaveBeenCalled();
  });
});

function stubbed(
  check: () => Promise<boolean>,
  start: () => Promise<void>,
  reachable: () => Promise<boolean> = () => Promise.resolve(true),
) {
  const ssh = runner(fakeSpawn());
  return {
    ssh,
    check: vi.spyOn(ssh, 'check').mockImplementation(check),
    start: vi.spyOn(ssh, 'start').mockImplementation(start),
    reachable: vi.spyOn(ssh, 'reachable').mockImplementation(reachable),
  };
}

describe('backoffMs', () => {
  test.each([
    { failures: 1, want: 30_000 },
    { failures: 2, want: 60_000 },
    { failures: 3, want: 120_000 },
    { failures: 4, want: 300_000 },
    { failures: 9, want: 300_000 },
  ])('waits $want ms after $failures failures', ({ failures, want }) => {
    // given
    const count = failures;

    // when
    const wait = backoffMs(count);

    // then
    expect(wait).toBe(want);
  });
});

function hooks() {
  const calls: string[] = [];
  return {
    calls,
    touch: vi.fn(() => calls.push('touch')),
    unreachable: vi.fn(() => calls.push('unreachable')),
    restarted: vi.fn(() => calls.push('restarted')),
    failed: vi.fn<(err: unknown) => void>(),
  };
}

describe('SshRunner.connect', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test('reuses a live master without a touch', async () => {
    // given
    const { ssh, start } = stubbed(
      () => Promise.resolve(true),
      () => Promise.resolve(),
    );
    const touch = vi.fn();
    const unreachable = vi.fn();
    // when
    const started = await ssh.connect({ touch, unreachable });
    // then
    expect(started).toBe(false);
    expect(touch).not.toHaveBeenCalled();
    expect(start).not.toHaveBeenCalled();
  });

  test('asks for a touch before starting a new master', async () => {
    // given
    const order: string[] = [];
    const { ssh } = stubbed(
      () => Promise.resolve(false),
      () => {
        order.push('start');
        return Promise.resolve();
      },
    );
    // when
    const started = await ssh.connect({ touch: () => order.push('touch'), unreachable: vi.fn() });
    // then
    expect(started).toBe(true);
    expect(order).toEqual(['touch', 'start']);
  });

  test('passes a start failure back after the touch', async () => {
    // given
    const err = new Error('starting ssh master: Host key verification failed.');
    const { ssh } = stubbed(
      () => Promise.resolve(false),
      () => Promise.reject(err),
    );
    const touch = vi.fn();
    const unreachable = vi.fn();
    // when
    const result = ssh.connect({ touch, unreachable });
    // then
    await expect(result).rejects.toBe(err);
    expect(touch).toHaveBeenCalledTimes(1);
  });

  test('shares one touch and one start between connects that overlap', async () => {
    // given
    let started: () => void = () => undefined;
    const { ssh, start } = stubbed(
      () => Promise.resolve(false),
      () =>
        new Promise<void>((resolve) => {
          started = resolve;
        }),
    );
    const touch = vi.fn();
    const unreachable = vi.fn();
    // when
    const first = ssh.connect({ touch, unreachable });
    const second = ssh.connect({ touch, unreachable });
    await vi.waitFor(() => {
      expect(start).toHaveBeenCalled();
    });
    started();
    // then
    await expect(Promise.all([first, second])).resolves.toEqual([true, true]);
    expect(touch).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledTimes(1);
  });

  test('connects again once an earlier connect has finished', async () => {
    // given
    const { ssh, start } = stubbed(
      () => Promise.resolve(false),
      () => Promise.resolve(),
    );
    await ssh.connect({ touch: vi.fn(), unreachable: vi.fn() });
    // when
    await ssh.connect({ touch: vi.fn(), unreachable: vi.fn() });
    // then
    expect(start).toHaveBeenCalledTimes(2);
  });

  test('connects again after an earlier connect failed', async () => {
    // given
    const start = vi.fn<() => Promise<void>>();
    start.mockRejectedValueOnce(new Error('starting ssh master: timing out')).mockResolvedValueOnce(undefined);
    const { ssh } = stubbed(() => Promise.resolve(false), start);

    vi.useFakeTimers();
    await ssh.connect({ touch: vi.fn(), unreachable: vi.fn() }).catch(() => undefined);
    vi.advanceTimersByTime(BACKOFF_MS);

    // when
    const again = await ssh.connect({ touch: vi.fn(), unreachable: vi.fn() });

    // then
    expect(again).toBe(true);
    expect(start).toHaveBeenCalledTimes(2);
  });

  test('skips the touch and the start when the VM does not answer', async () => {
    // given
    const { ssh, start } = stubbed(
      () => Promise.resolve(false),
      () => Promise.resolve(),
      () => Promise.resolve(false),
    );
    const h = hooks();

    // when
    const started = await ssh.connect(h);

    // then
    expect(started).toBe(false);
    expect(start).not.toHaveBeenCalled();
    expect(h.calls).toEqual(['unreachable']);
  });

  test('reports the outage once while the VM stays down', async () => {
    // given
    const { ssh } = stubbed(
      () => Promise.resolve(false),
      () => Promise.resolve(),
      () => Promise.resolve(false),
    );
    const h = hooks();

    // when
    for (let i = 0; i < 5; i++) {
      await ssh.connect(h);
    }

    // then
    expect(h.calls).toEqual(['unreachable']);
  });

  test('asks for a touch once the VM answers again', async () => {
    // given
    const reachable = vi.fn<() => Promise<boolean>>().mockResolvedValueOnce(false).mockResolvedValue(true);
    const { ssh, start } = stubbed(
      () => Promise.resolve(false),
      () => Promise.resolve(),
      reachable,
    );
    const h = hooks();
    await ssh.connect(h);

    // when
    const started = await ssh.connect(h);

    // then
    expect(started).toBe(true);
    expect(start).toHaveBeenCalledTimes(1);
    expect(h.calls).toEqual(['unreachable', 'touch']);
  });

  test('reports a second outage after the link came back', async () => {
    // given
    const check = vi.fn<() => Promise<boolean>>().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    check.mockResolvedValue(false);
    const { ssh } = stubbed(
      check,
      () => Promise.resolve(),
      () => Promise.resolve(false),
    );
    const h = hooks();
    await ssh.connect(h);
    await ssh.connect(h);

    // when
    await ssh.connect(h);

    // then
    expect(h.calls).toEqual(['unreachable', 'unreachable']);
  });

  test('resets the backoff after a good connect', async () => {
    // given
    vi.useFakeTimers();
    const check = vi.fn<() => Promise<boolean>>().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    check.mockResolvedValue(false);
    const start = vi.fn<() => Promise<void>>().mockRejectedValue(new Error('starting ssh master: timing out'));
    const { ssh } = stubbed(check, start);
    const h = hooks();
    await ssh.connect(h).catch(() => undefined);
    await ssh.connect(h);

    // when
    await ssh.connect(h).catch(() => undefined);
    vi.advanceTimersByTime(BACKOFF_MS);
    await ssh.connect(h).catch(() => undefined);

    // then
    expect(h.touch).toHaveBeenCalledTimes(3);
  });

  test('waits out the backoff before asking for another touch', async () => {
    // given
    vi.useFakeTimers();
    const { ssh } = stubbed(
      () => Promise.resolve(false),
      () => Promise.reject(new Error('starting ssh master: timing out')),
    );
    const h = hooks();
    await ssh.connect(h).catch(() => undefined);

    // when
    vi.advanceTimersByTime(BACKOFF_MS - 1);
    const early = await ssh.connect(h);
    const touchesBefore = h.touch.mock.calls.length;
    vi.advanceTimersByTime(1);
    await ssh.connect(h).catch(() => undefined);

    // then
    expect(early).toBe(false);
    expect(touchesBefore).toBe(1);
    expect(h.touch).toHaveBeenCalledTimes(2);
  });
});

describe('SshRunner.keepAlive', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('asks for a touch and restarts the master after a failed check', async () => {
    // given
    const { ssh, check, start } = stubbed(
      () => Promise.resolve(false),
      () => Promise.resolve(),
    );
    const h = hooks();
    // when
    const stop = ssh.keepAlive(h);
    await vi.advanceTimersByTimeAsync(30_000);
    stop();
    // then
    expect(check).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledTimes(1);
    expect(h.calls).toEqual(['touch', 'restarted']);
  });

  test('leaves a live master alone', async () => {
    // given
    const { ssh, check, start } = stubbed(
      () => Promise.resolve(true),
      () => Promise.resolve(),
    );
    const h = hooks();
    // when
    const stop = ssh.keepAlive(h);
    await vi.advanceTimersByTimeAsync(30_000);
    stop();
    // then
    expect(check).toHaveBeenCalledTimes(1);
    expect(start).not.toHaveBeenCalled();
    expect(h.calls).toEqual([]);
  });

  test('sends a start failure to failed', async () => {
    // given
    const err = new Error('starting ssh master: boom');
    const { ssh } = stubbed(
      () => Promise.resolve(false),
      () => Promise.reject(err),
    );
    const h = hooks();
    // when
    const stop = ssh.keepAlive(h);
    await vi.advanceTimersByTimeAsync(30_000);
    stop();
    // then
    expect(h.failed).toHaveBeenCalledWith(err);
    expect(h.restarted).not.toHaveBeenCalled();
  });

  test('a hung check times out and reaches failed', async () => {
    // given
    const child = openChild();
    const ssh = runner(fakeSpawn(child));
    const h = hooks();
    // when
    const stop = ssh.keepAlive(h);
    await vi.advanceTimersByTimeAsync(60_000);
    stop();
    // then
    expect(child.kill).toHaveBeenCalled();
    expect(h.failed).toHaveBeenCalledWith(new Error('running command: timing out after 3000ms'));
  });

  test('stop ends the interval', async () => {
    // given
    const { ssh, check } = stubbed(
      () => Promise.resolve(true),
      () => Promise.resolve(),
    );
    const stop = ssh.keepAlive(hooks());
    // when
    stop();
    await vi.advanceTimersByTimeAsync(90_000);
    // then
    expect(check).not.toHaveBeenCalled();
  });

  test('stays quiet across a whole outage', async () => {
    // given
    const { ssh, start } = stubbed(
      () => Promise.resolve(false),
      () => Promise.resolve(),
      () => Promise.resolve(false),
    );
    const h = hooks();

    // when
    const stop = ssh.keepAlive(h);
    await vi.advanceTimersByTimeAsync(10 * 30_000);
    stop();

    // then
    expect(h.calls).toEqual(['unreachable']);
    expect(start).not.toHaveBeenCalled();
  });

  test('asks for one touch when the VM comes back', async () => {
    // given
    let master = false;
    let ticks = 0;
    const { ssh } = stubbed(
      () => Promise.resolve(master),
      () => {
        master = true;
        return Promise.resolve();
      },
      () => Promise.resolve(++ticks > 3),
    );
    const h = hooks();

    // when
    const stop = ssh.keepAlive(h);
    await vi.advanceTimersByTimeAsync(6 * 30_000);
    stop();

    // then
    expect(h.calls).toEqual(['unreachable', 'touch', 'restarted']);
  });

  test('ticks never overlap', async () => {
    // given
    const { ssh, check } = stubbed(
      () => new Promise<boolean>(() => undefined),
      () => Promise.resolve(),
    );
    // when
    const stop = ssh.keepAlive(hooks());
    await vi.advanceTimersByTimeAsync(90_000);
    stop();
    // then
    expect(check).toHaveBeenCalledTimes(1);
  });
});
