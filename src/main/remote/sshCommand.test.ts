import { execFileSync } from 'node:child_process';
import { describe, expect, test } from 'vitest';
import type { RemoteConfig } from '@shared/types/config/remoteConfig';
import { remoteCommand, shellQuote, sshArgs, sshCommand, sshTarget } from './sshCommand';

const remote: RemoteConfig = {
  host: '192.0.2.5',
  user: 'dev',
  keyPath: '/k/id',
  knownHostsPath: '/k/known_hosts',
  vaultSocket: null,
};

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

describe('sshArgs', () => {
  test('passes the key, the known hosts file, and a control path under the config dir', () => {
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
      'ControlPath=/c/ssh-%C',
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
    ]);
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
