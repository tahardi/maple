import { execFileSync } from 'node:child_process';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { RemoteConfig } from '@shared/types/config/remoteConfig';
import { controlPath, remoteCommand, shellQuote, sshArgs, sshCommand, sshTarget } from './sshCommand';

const remote: RemoteConfig = {
  host: '192.0.2.5',
  user: 'dev',
  keyPath: '/k/id',
  knownHostsPath: '/k/known_hosts',
  vaultSocket: null,
};

beforeEach(() => {
  vi.stubEnv('XDG_RUNTIME_DIR', '/run/u');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('shellQuote', () => {
  test.each([
    { arg: 'abc', want: "'abc'" },
    { arg: "it's", want: "'it'\\''s'" },
    { arg: '', want: "''" },
  ])('quotes $arg', ({ arg, want }) => {
    // given
    const input = arg;
    // when
    const quoted = shellQuote(input);
    // then
    expect(quoted).toBe(want);
  });

  test('survives sh -c as one word', () => {
    // given
    const s = "a b; rm -rf ~ $(x) 'q'";
    // when
    const out = execFileSync('sh', ['-c', `printf %s ${shellQuote(s)}`]).toString('utf8');
    // then
    expect(out).toBe(s);
  });
});

describe('remoteCommand', () => {
  test.each([
    { name: 'plain', cwd: undefined, want: "exec 'git' 'status'" },
    { name: 'cwd', cwd: '/home/dev/x', want: "cd '/home/dev/x' && exec 'git' 'status'" },
  ])('builds the $name form', ({ cwd, want }) => {
    // given
    const cmd = ['git', 'status'];
    // when
    const text = remoteCommand(cmd, cwd);
    // then
    expect(text).toBe(want);
  });
});

describe('controlPath', () => {
  test.each([
    { name: 'the runtime dir when it is set', runtimeDir: '/run/u', configDir: '/cfg', want: '/run/u/maple-ssh-%C' },
    {
      name: 'the config dir when XDG_RUNTIME_DIR is unset',
      runtimeDir: undefined,
      configDir: '/cfg',
      want: '/cfg/ssh-%C',
    },
    { name: 'the config dir when XDG_RUNTIME_DIR is empty', runtimeDir: '', configDir: '/cfg', want: '/cfg/ssh-%C' },
  ])('uses $name', ({ runtimeDir, configDir, want }) => {
    // given
    vi.stubEnv('XDG_RUNTIME_DIR', runtimeDir);
    // when
    const path = controlPath(configDir);
    // then
    expect(path).toBe(want);
  });

  test('keeps the socket path inside the 108-byte limit for a worktree config dir', () => {
    // given
    vi.stubEnv('XDG_RUNTIME_DIR', '/run/user/1000');
    const dir = '/home/bear/Documents/code/wts/maple-xena-183-try-vm-config/.maple-try';
    // when
    const bytes = Buffer.byteLength(controlPath(dir).replace('%C', 'a'.repeat(40)));
    // then
    expect(bytes).toBeLessThan(108);
  });
});

describe('sshArgs', () => {
  test('passes the key, the known hosts file, and the control path', () => {
    // given
    const configDir = '/c';
    // when
    const args = sshArgs(remote, configDir);
    // then
    expect(args).toEqual([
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
    ]);
  });

  test('keeps the shared connection for four hours', () => {
    // given
    const configDir = '/c';
    // when
    const args = sshArgs(remote, configDir);
    // then
    expect(args).toContain('ControlPersist=4h');
    expect(args).not.toContain('ControlPersist=10m');
  });
});

describe('sshTarget', () => {
  test('joins the user and host', () => {
    // when
    const target = sshTarget(remote);
    // then
    expect(target).toBe('dev@192.0.2.5');
  });
});

describe('sshCommand', () => {
  test('ends with the target and the quoted remote command', () => {
    // when
    const args = sshCommand(remote, '/c', ['find', '/a b']);
    // then
    expect(args.slice(-3)).toEqual(['dev@192.0.2.5', '--', "exec 'find' '/a b'"]);
    expect(args.slice(0, -3)).toEqual(sshArgs(remote, '/c'));
  });
});
