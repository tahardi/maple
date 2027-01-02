import { execFileSync, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { connect } from 'node:net';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { errorText } from '../../../src/shared/errors/errorText';

const HOST = '127.0.0.1';
const PORT = 22;
const START_TIMEOUT_MS = 10_000;

export type SshVm = {
  remote: { host: string; user: string; keyPath: string };
  start(): Promise<void>;
  stop(): Promise<void>;
  dropLink(): void;
  close(): Promise<void>;
};

function answers(): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host: HOST, port: PORT });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
  });
}

async function waitForPort(log: string): Promise<void> {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (!(await answers())) {
    if (Date.now() > deadline) {
      throw new Error(`starting the SSH stand-in: nothing answers on ${HOST}:${String(PORT)}; see ${log}`);
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

function keygen(path: string): string {
  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-f', path]);
  const [type, key] = readFileSync(`${path}.pub`, 'utf8').trim().split(' ');
  return `${type} ${key}`;
}

export async function startSshVm(root: string, path: string): Promise<SshVm> {
  const { username: user, homedir } = userInfo();
  if (homedir !== `/home/${user}`) {
    throw new Error(`starting the SSH stand-in: Maple expects the VM home at /home/${user}, but it is ${homedir}`);
  }

  const dir = join(root, 'vm');
  mkdirSync(dir);
  const hostKey = join(dir, 'host_ed25519');
  const keyPath = join(dir, 'client_ed25519');
  const authorizedKeys = join(dir, 'authorized_keys');
  const knownHosts = join(root, '.config', 'xena', 'known_hosts');
  const config = join(dir, 'sshd_config');
  const log = join(dir, 'sshd.log');
  mkdirSync(join(root, '.config', 'xena'), { recursive: true });
  writeFileSync(knownHosts, `${HOST} ${keygen(hostKey)}\n`);
  writeFileSync(authorizedKeys, `${keygen(keyPath)}\n`);
  writeFileSync(
    config,
    [
      `ListenAddress ${HOST}:${String(PORT)}`,
      `HostKey ${hostKey}`,
      `PidFile ${join(dir, 'sshd.pid')}`,
      `AuthorizedKeysFile ${authorizedKeys}`,
      'StrictModes no',
      'PasswordAuthentication no',
      'KbdInteractiveAuthentication no',
      'AuthenticationMethods publickey',
      `AllowUsers ${user}`,
      'AllowTcpForwarding yes',
      'X11Forwarding no',
      'LogLevel VERBOSE',
      `SetEnv PATH=${path} TMUX_TMPDIR=${root}`,
      '',
    ].join('\n'),
  );

  let sshd: ChildProcess | null = null;

  const vm: SshVm = {
    remote: { host: HOST, user, keyPath },
    async start() {
      if (await answers()) {
        throw new Error(
          `starting the SSH stand-in: something already answers on ${HOST}:${String(PORT)}; stop it first`,
        );
      }
      const child = spawn('/usr/sbin/sshd', ['-D', '-f', config, '-E', log], { detached: true, stdio: 'ignore' });
      sshd = child;
      const failed = new Promise<never>((_, reject) => {
        child.once('error', (err) => {
          reject(new Error(`starting the SSH stand-in: ${errorText(err)}`));
        });
      });
      try {
        await Promise.race([waitForPort(log), failed]);
      } catch (err) {
        await vm.stop();
        throw err;
      }
      const found = spawnSync('ssh', [
        '-F',
        'none',
        '-i',
        keyPath,
        '-o',
        'IdentitiesOnly=yes',
        '-o',
        `UserKnownHostsFile=${knownHosts}`,
        '-o',
        'StrictHostKeyChecking=yes',
        '-o',
        'BatchMode=yes',
        `${user}@${HOST}`,
        '--',
        'command -v claude && command -v tmux',
      ]);
      if (found.status !== 0) {
        await vm.stop();
        throw new Error(
          `starting the SSH stand-in: claude or tmux is not on the far side's PATH: ${found.stderr.toString().trim()}`,
        );
      }
    },
    async stop() {
      const child = sshd;
      sshd = null;
      if (child?.pid === undefined || child.exitCode !== null || child.signalCode !== null) {
        return;
      }
      const exited = new Promise((resolve) => child.once('exit', resolve));
      process.kill(-child.pid, 'SIGTERM');
      await exited;
    },
    dropLink() {
      spawnSync('ssh', [
        '-F',
        'none',
        '-o',
        `ControlPath=${join(root, 'maple-ssh-%C')}`,
        '-O',
        'exit',
        `${user}@${HOST}`,
      ]);
    },
    async close() {
      vm.dropLink();
      await vm.stop();
    },
  };
  await vm.start();
  return vm;
}
