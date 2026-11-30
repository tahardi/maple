import { join } from 'node:path';
import type { RemoteConfig } from '@shared/types/config/remoteConfig';

export function shellQuote(arg: string): string {
  return `'${arg.replaceAll("'", "'\\''")}'`;
}

export function remoteCommand(cmd: string[], cwd?: string): string {
  const run = `exec ${cmd.map(shellQuote).join(' ')}`;
  return cwd === undefined ? run : `cd ${shellQuote(cwd)} && ${run}`;
}

export function sshTarget(remote: RemoteConfig): string {
  return `${remote.user}@${remote.host}`;
}

export function sshArgs(remote: RemoteConfig, configDir: string): string[] {
  return [
    '-F',
    'none',
    '-i',
    remote.keyPath,
    '-o',
    'IdentitiesOnly=yes',
    '-o',
    `UserKnownHostsFile=${remote.knownHostsPath}`,
    '-o',
    'StrictHostKeyChecking=yes',
    '-o',
    'ControlMaster=auto',
    '-o',
    `ControlPath=${join(configDir, 'ssh-%C')}`,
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

export function sshCommand(remote: RemoteConfig, configDir: string, cmd: string[], cwd?: string): string[] {
  return [...sshArgs(remote, configDir), sshTarget(remote), '--', remoteCommand(cmd, cwd)];
}
