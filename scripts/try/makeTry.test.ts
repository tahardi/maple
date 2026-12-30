import { spawn, spawnSync, type SpawnSyncReturns } from 'node:child_process';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const repo = join(import.meta.dirname, '..', '..');
const CONFIG = '{"worktreesDir":"~/wts"}';

describe('make try', () => {
  let dir = '';
  let tryDir = '';
  let socket = '';

  function fake(name: string, body: string) {
    const path = join(dir, 'bin', name);
    writeFileSync(path, `#!/bin/sh\n${body}\n`);
    chmodSync(path, 0o755);
  }

  function env(): NodeJS.ProcessEnv {
    const vars: NodeJS.ProcessEnv = {
      ...process.env,
      HOME: dir,
      PATH: [join(dir, 'bin'), process.env.PATH].join(delimiter),
    };
    delete vars.MAKEFLAGS;
    delete vars.MAKELEVEL;
    delete vars.MAPLE_LOCAL_RUNNER;
    return vars;
  }

  function make(...args: string[]): SpawnSyncReturns<string> {
    return spawnSync('make', args, { cwd: dir, env: env(), encoding: 'utf8', timeout: 30_000 });
  }

  function read(file: string): string {
    return readFileSync(join(dir, file), 'utf8');
  }

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'maple-make-try-'));
    tryDir = join(dir, '.maple-try');
    socket = join(tryDir, `tmux-${String(process.getuid?.())}`, 'maple');
    mkdirSync(join(dir, 'bin'));
    mkdirSync(join(dir, 'node_modules'));
    mkdirSync(join(dir, '.config', 'maple'), { recursive: true });
    cpSync(join(repo, 'Makefile'), join(dir, 'Makefile'));
    cpSync(join(repo, 'scripts', 'try'), join(dir, 'scripts', 'try'), { recursive: true });
    writeFileSync(join(dir, 'package-lock.json'), '{}');
    writeFileSync(join(dir, 'node_modules', '.package-lock.json'), '{}');
    writeFileSync(join(dir, '.config', 'maple', 'config.json'), CONFIG);
    fake('npm', `printf '%s\\n' "$MAPLE_CONFIG_DIR" "$MAPLE_LOCAL_RUNNER" > "${join(dir, 'npm.log')}"`);
    fake('tmux', `printf '%s\\n' "$*" >> "${join(dir, 'tmux.log')}"`);
    fake('gh', 'echo OPEN');
    writeFileSync(join(dir, '.git'), 'gitdir: /nowhere\n');
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test('starts Maple on a copy of the full config with local sessions', () => {
    // when
    const result = make('try');
    // then
    expect(result.status).toBe(0);
    expect(read('npm.log')).toBe(`${tryDir}\n1\n`);
    expect(read('.maple-try/config.json')).toBe(CONFIG);
  });

  test.each([
    { name: 'closes', code: 0 },
    { name: 'fails', code: 3 },
  ])('stops only its own sessions when Maple $name', ({ code }) => {
    // given
    fake('npm', `exit ${String(code)}`);
    // when
    const result = make('try');
    // then
    expect(result.status === 0).toBe(code === 0);
    expect(read('tmux.log')).toBe(`-S ${socket} kill-server\n`);
  });

  test.each<{ name: string; signal: NodeJS.Signals }>([
    { name: 'Ctrl+C', signal: 'SIGINT' },
    { name: 'closing the terminal', signal: 'SIGHUP' },
  ])('stops its sessions on $name', async ({ signal }) => {
    // given
    fake('npm', `touch "${join(dir, 'started')}"\nexec sleep 30`);
    const child = spawn('make', ['try'], { cwd: dir, env: env(), detached: true, stdio: 'ignore' });
    const ended = new Promise((resolve) => child.once('exit', resolve));
    await vi.waitFor(() => {
      expect(existsSync(join(dir, 'started'))).toBe(true);
    });
    // when
    if (child.pid === undefined) {
      throw new Error('starting make: no process id');
    }
    process.kill(-child.pid, signal);
    // then
    await ended;
    await vi.waitFor(() => {
      expect(read('tmux.log')).toBe(`-S ${socket} kill-server\n`);
    });
  });

  test.each([
    { state: 'MERGED', reason: 'the PR is merged' },
    { state: 'CLOSED', reason: 'the PR is closed' },
  ])('ends Maple and its sessions once $reason', ({ state, reason }) => {
    // given
    fake('gh', `echo ${state}`);
    fake('npm', 'sleep 10');
    const start = Date.now();
    // when
    const result = make('try', 'try_poll=0.1');
    // then
    expect(Date.now() - start).toBeLessThan(5_000);
    expect(result.status).toBe(0);
    expect(result.stderr).toContain(`make: ending make try: ${reason}`);
    expect(read('tmux.log')).toContain(`-S ${socket} kill-server`);
  });

  test.each([
    { name: 'its .git is gone', npm: 'rm -f .git; sleep 10' },
    { name: 'its scripts are gone too', npm: 'sleep 0.5; rm -rf .git scripts; sleep 10' },
    { name: 'its try folder is gone too', npm: 'sleep 0.5; rm -rf .git scripts .maple-try; sleep 10' },
  ])('ends Maple and its sessions once the worktree is gone and $name', ({ npm }) => {
    // given
    fake('npm', npm);
    const start = Date.now();
    // when
    const result = make('try', 'try_poll=0.1');
    // then
    expect(Date.now() - start).toBeLessThan(5_000);
    expect(result.status).toBe(0);
    expect(result.stderr).toContain('make: ending make try: the worktree is gone');
    expect(result.stderr).not.toContain('No such file');
    expect(read('tmux.log')).toContain(`-S ${socket} kill-server`);
  });

  test('ends Maple and its sessions after try_max seconds', () => {
    // given
    fake('npm', 'sleep 10');
    const start = Date.now();
    // when
    const result = make('try', 'try_poll=0.1', 'try_max=1');
    // then
    expect(Date.now() - start).toBeLessThan(5_000);
    expect(result.status).toBe(0);
    expect(result.stderr).toContain('make: ending make try: it hit the try_max limit of 1 seconds');
    expect(read('tmux.log')).toContain(`-S ${socket} kill-server`);
  });

  test.each([
    { name: 'open', gh: 'echo OPEN' },
    { name: 'not found', gh: 'exit 1' },
  ])('keeps Maple running while the PR is $name', ({ gh }) => {
    // given
    fake('gh', gh);
    fake('npm', 'sleep 1');
    // when
    const result = make('try', 'try_poll=0.1');
    // then
    expect(result.status).toBe(0);
    expect(result.stderr).not.toContain('ending make try');
  });

  test('the watcher quits without stopping anything once make try is gone', async () => {
    // given
    const shell = spawn('sleep', ['0.2']);
    const gone = new Promise((resolve) => shell.once('exit', resolve));
    if (shell.pid === undefined) {
      throw new Error('starting sleep: no process id');
    }
    const pid = String(shell.pid);
    await gone;
    // when
    const result = spawnSync('bash', ['scripts/try/expire.sh', pid, tryDir, '1', '0.1'], {
      cwd: dir,
      env: env(),
      encoding: 'utf8',
      timeout: 5_000,
    });
    // then
    expect(result.status).toBe(0);
    expect(result.stderr).not.toContain('ending make try');
    expect(existsSync(join(dir, 'tmux.log'))).toBe(false);
  });

  test('try-clean stops a session that outlived its tmux server and removes the folder', async () => {
    // given
    mkdirSync(tryDir);
    const session = spawn(process.execPath, [
      '-e',
      'setInterval(() => {}, 1000)',
      '--',
      '--settings',
      join(tryDir, 'hooksFile.json'),
    ]);
    const ended = new Promise((resolve) => session.once('exit', resolve));
    await new Promise((resolve) => session.once('spawn', resolve));
    // when
    const result = make('try-clean');
    // then
    await ended;
    expect(result.status).toBe(0);
    expect(result.stdout).toContain('nothing from make try is left');
    expect(existsSync(tryDir)).toBe(false);
  });

  test('try-clean succeeds when there is nothing to clean', () => {
    // when
    const result = make('try-clean');
    // then
    expect(result.status).toBe(0);
  });
});
