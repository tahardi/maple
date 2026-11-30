import { spawn as childSpawn } from 'node:child_process';
import { connect as netConnect } from 'node:net';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { spawn as ptySpawn, type IPty } from 'node-pty';
import type { RemoteConfig } from '@shared/types/config/remoteConfig';
import { parentEnv } from '@main/util/parentEnv';
import {
  collect,
  followLines,
  MAX_BUFFER,
  vmHome,
  type ExecOptions,
  type ExecResult,
  type PtyOptions,
  type Runner,
} from './runner';

export type SshDeps = { spawn: typeof childSpawn; spawnPty: typeof ptySpawn; connect: typeof netConnect };

export type ConnectHooks = { touch: () => void; unreachable: () => void };

export type KeepAliveHooks = ConnectHooks & { restarted: () => void; failed: (err: unknown) => void };

export const KEEP_ALIVE_MS = 30_000;
export const START_TIMEOUT_MS = 60_000;
export const SSH_PORT = 22;
export const REACHABLE_TIMEOUT_MS = 3_000;
export const BACKOFF_MS = 30_000;
export const BACKOFF_MAX_MS = 300_000;
export const LINK_CHECK_MS = 3_000;
export const SSH_FAILED = 255;
export const LINK_DOWN = 'reaching the VM: the link is down; Maple reconnects when the VM answers';

export function backoffMs(failures: number): number {
  const wait = BACKOFF_MS * 2 ** (failures - 1);
  return wait > BACKOFF_MAX_MS / 2 ? BACKOFF_MAX_MS : wait;
}

export function shellQuote(arg: string): string {
  return `'${arg.replaceAll("'", "'\\''")}'`;
}

export function controlPath(configDir: string): string {
  const runtimeDir = process.env.XDG_RUNTIME_DIR;
  return runtimeDir ? join(runtimeDir, 'maple-ssh-%C') : join(configDir, 'ssh-%C');
}

export function remoteCommand(cmd: string[], cwd?: string): string {
  const run = `exec ${cmd.map(shellQuote).join(' ')}`;
  return cwd === undefined ? run : `cd ${shellQuote(cwd)} && ${run}`;
}

export class SshRunner implements Runner {
  private connecting: Promise<boolean> | null = null;
  private linked = true;
  private checking: Promise<boolean> | null = null;
  private failures = 0;
  private nextAttempt = 0;
  private reported = false;

  constructor(
    private readonly remote: RemoteConfig,
    private readonly configDir: string,
    private readonly deps: SshDeps = { spawn: childSpawn, spawnPty: ptySpawn, connect: netConnect },
  ) {}

  async exec(cmd: string[], opts: ExecOptions = {}): Promise<ExecResult> {
    const result = await this.run(remoteCommand(cmd, opts.cwd), opts.input, opts.maxBuffer ?? MAX_BUFFER, opts.timeout);
    return { ...result, stdout: result.stdout.toString('utf8') };
  }

  spawnPty(cmd: string[], opts: PtyOptions): IPty {
    if (!this.linked) {
      throw new Error(LINK_DOWN);
    }

    const sendEnv = Object.keys(opts.env).flatMap((key) => ['-o', `SendEnv=${key}`]);
    return this.deps.spawnPty(
      'ssh',
      [...this.base(), ...sendEnv, '-t', this.target, '--', remoteCommand(cmd, opts.cwd)],
      {
        name: 'xterm-256color',
        cols: opts.cols,
        rows: opts.rows,
        cwd: homedir(),
        env: { ...parentEnv(), ...opts.env, TERM: 'xterm-256color' },
      },
    );
  }

  async readFile(path: string): Promise<Buffer> {
    const result = await this.run(remoteCommand(['cat', '--', path]), undefined, MAX_BUFFER);
    if (result.code === 0) {
      return result.stdout;
    }
    const err = new Error(`reading ${path}: ${result.stderr.trim()}`);
    if (result.stderr.includes('No such file or directory')) {
      throw Object.assign(err, { code: 'ENOENT' });
    }
    throw err;
  }

  follow(path: string, onLine: (line: string) => void): () => void {
    const command = remoteCommand(['tail', '-n', '0', '-F', '--', path]);
    return followLines(() => {
      if (!this.linked) {
        return null;
      }

      const child = this.deps.spawn('ssh', [...this.base(), this.target, '--', command]);
      child.on('close', (code: number | null) => {
        if (code === SSH_FAILED) {
          void this.linkState().catch(() => false);
        }
      });
      return child;
    }, onLine);
  }

  async start(): Promise<void> {
    const forward =
      this.remote.vaultSocket === null
        ? []
        : ['-R', `${vmHome(this.remote)}/.xena/vault.sock:${this.remote.vaultSocket}`];
    const child = this.deps.spawn('ssh', [
      ...this.base(),
      '-f',
      '-N',
      '-o',
      'ExitOnForwardFailure=yes',
      '-o',
      'ConnectTimeout=10',
      ...forward,
      this.target,
    ]);
    const result = await collect(child, undefined, MAX_BUFFER, START_TIMEOUT_MS).catch(() => {
      throw new Error(
        `starting ssh master: timing out after ${String(START_TIMEOUT_MS / 1000)}s waiting for the VM or a YubiKey touch`,
      );
    });
    if (result.code !== 0) {
      throw new Error(`starting ssh master: ${result.stderr.trim()}`);
    }
  }

  async reachable(): Promise<boolean> {
    const socket = this.deps.connect({ host: this.remote.host, port: SSH_PORT });
    return new Promise((resolve) => {
      const settle = (answered: boolean): void => {
        socket.destroy();
        resolve(answered);
      };

      socket.setTimeout(REACHABLE_TIMEOUT_MS);
      socket.once('connect', () => {
        settle(true);
      });
      socket.on('error', () => {
        settle(false);
      });
      socket.once('timeout', () => {
        settle(false);
      });
    });
  }

  async check(timeoutMs?: number): Promise<boolean> {
    const child = this.deps.spawn('ssh', [...this.base(), '-O', 'check', this.target]);
    const result = await collect(child, undefined, MAX_BUFFER, timeoutMs);
    return result.code === 0;
  }

  connect(hooks: ConnectHooks): Promise<boolean> {
    this.connecting ??= this.reconnect(hooks).finally(() => {
      this.connecting = null;
    });
    return this.connecting;
  }

  // ponytail: one extra ssh -O check per runner call, deduped; add a short result cache if the spawn churn shows
  private linkState(): Promise<boolean> {
    this.checking ??= this.check(LINK_CHECK_MS)
      .then(
        (up) => {
          this.linked = up;
          return up;
        },
        (err: unknown) => {
          this.linked = false;
          throw err;
        },
      )
      .finally(() => {
        this.checking = null;
      });
    return this.checking;
  }

  private async reconnect(hooks: ConnectHooks): Promise<boolean> {
    if (await this.linkState()) {
      this.failures = 0;
      this.nextAttempt = 0;
      this.reported = false;
      return false;
    }

    if (!(await this.reachable())) {
      if (!this.reported) {
        this.reported = true;
        hooks.unreachable();
      }
      return false;
    }

    if (Date.now() < this.nextAttempt) {
      return false;
    }

    hooks.touch();
    try {
      await this.start();
      this.linked = true;
    } catch (err) {
      this.failures += 1;
      this.nextAttempt = Date.now() + backoffMs(this.failures);
      throw err;
    }

    return true;
  }

  keepAlive(hooks: KeepAliveHooks, intervalMs = KEEP_ALIVE_MS): () => void {
    let busy = false;
    const tick = async (): Promise<void> => {
      if (busy) {
        return;
      }
      busy = true;
      try {
        if (await this.connect(hooks)) {
          hooks.restarted();
        }
      } catch (err) {
        hooks.failed(err);
      } finally {
        busy = false;
      }
    };
    const timer = setInterval(() => void tick(), intervalMs);
    return () => {
      clearInterval(timer);
    };
  }

  private get target(): string {
    return `${this.remote.user}@${this.remote.host}`;
  }

  private base(): string[] {
    return [
      '-F',
      'none',
      '-i',
      this.remote.keyPath,
      '-o',
      'IdentitiesOnly=yes',
      '-o',
      `UserKnownHostsFile=${this.remote.knownHostsPath}`,
      '-o',
      'StrictHostKeyChecking=yes',
      '-o',
      'ControlMaster=auto',
      '-o',
      `ControlPath=${controlPath(this.configDir)}`,
      '-o',
      'ControlPersist=10m',
      '-o',
      'ForwardX11=no',
      '-o',
      'ForwardAgent=no',
      '-o',
      'ServerAliveInterval=15',
      '-o',
      'ServerAliveCountMax=3',
    ];
  }

  private async run(
    command: string,
    input: string | undefined,
    maxBuffer: number,
    timeoutMs?: number,
  ): ReturnType<typeof collect> {
    if (!(await this.linkState().catch(() => false))) {
      throw new Error(LINK_DOWN);
    }

    const child = this.deps.spawn('ssh', [...this.base(), this.target, '--', command]);
    return collect(child, input, maxBuffer, timeoutMs);
  }
}
