import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import type { PreflightProblem } from '@shared/types/app/preflightProblem';
import type { Runner as Remote } from '@main/remote/runner';
import { fakeRunner as fakeRemoteRunner } from '@main/testing/fakeRunner';
import { defaultRunner, runPreflight, type Runner } from './preflight';

const timeout = vi.hoisted(() => ({ ms: 30_000 }));

vi.mock('@main/util/commandTimeout', () => ({
  get COMMAND_TIMEOUT_MS() {
    return timeout.ms;
  },
  MERGE_TIMEOUT_MS: 120_000,
}));

const dir = mkdtempSync(join(tmpdir(), 'maple-preflight-'));
const presentEnv = join(dir, 'env');
const missingEnv = join(dir, 'missing');
writeFileSync(presentEnv, '');
const home = '/home/dev';

function fakeRunner(codes: Record<string, number>): Runner {
  return (cmd, args) => Promise.resolve({ code: codes[`${cmd} ${args.join(' ')}`] ?? 0, stdout: '', stderr: '' });
}

function remoteRunner(codes: Record<string, number> = {}, claudeJson: string | null = '{}'): Remote {
  return fakeRemoteRunner({
    exec: vi.fn((cmd: string[]) => Promise.resolve({ code: codes[cmd.join(' ')] ?? 0, stdout: '', stderr: '' })),
    readFile: vi.fn(() =>
      claudeJson === null ? Promise.reject(new Error('no such file')) : Promise.resolve(Buffer.from(claudeJson)),
    ),
  });
}

describe('runPreflight', () => {
  test.each<{
    name: string;
    codes: Record<string, number>;
    vmCodes?: Record<string, number>;
    envPath: string;
    expected: PreflightProblem[];
  }>([
    { name: 'all present', codes: {}, envPath: presentEnv, expected: [] },
    {
      name: 'claude missing in the VM',
      codes: {},
      vmCodes: { 'claude --version': 127 },
      envPath: presentEnv,
      expected: [{ tool: 'claude', message: 'claude is not on PATH' }],
    },
    {
      name: 'tmux missing in the VM',
      codes: {},
      vmCodes: { 'tmux -V': 127 },
      envPath: presentEnv,
      expected: [{ tool: 'tmux', message: 'tmux is not on PATH' }],
    },
    {
      name: 'ssh missing',
      codes: { 'ssh -V': 127 },
      envPath: presentEnv,
      expected: [{ tool: 'ssh', message: 'ssh is not on PATH' }],
    },
    {
      name: 'claude missing on the desktop only',
      codes: { 'claude --version': 127, 'git --version': 127, 'tmux -V': 127, 'jq --version': 127 },
      envPath: presentEnv,
      expected: [],
    },
    {
      name: 'gh logged out',
      codes: { 'gh auth status': 1 },
      envPath: presentEnv,
      expected: [{ tool: 'gh-auth', message: 'gh is not logged in; run gh auth login' }],
    },
    {
      name: 'env file missing',
      codes: {},
      envPath: missingEnv,
      expected: [{ tool: 'jira-env', message: `Jira credentials file ${missingEnv} does not exist` }],
    },
    {
      name: 'gh missing',
      codes: { 'gh --version': 127, 'gh auth status': 127 },
      envPath: presentEnv,
      expected: [{ tool: 'gh', message: 'gh is not on PATH' }],
    },
    {
      name: 'git missing in the VM',
      codes: {},
      vmCodes: { 'git --version': 127 },
      envPath: presentEnv,
      expected: [{ tool: 'git', message: 'git is not on PATH' }],
    },
    {
      name: 'jq missing in the VM',
      codes: {},
      vmCodes: { 'jq --version': 127 },
      envPath: presentEnv,
      expected: [{ tool: 'jq', message: 'jq is not on PATH' }],
    },
    {
      name: 'the VM unreachable over ssh',
      codes: {},
      vmCodes: { 'claude --version': 255, 'git --version': 255, 'tmux -V': 255, 'jq --version': 255 },
      envPath: presentEnv,
      expected: ['claude', 'git', 'tmux', 'jq'].map((tool) => ({
        tool: tool as PreflightProblem['tool'],
        message: `checking ${tool} in the VM: exit code 255`,
      })),
    },
    {
      name: 'everything missing',
      codes: { 'gh --version': 127, 'gh auth status': 127, 'ssh -V': 127 },
      vmCodes: { 'claude --version': 127, 'git --version': 127, 'tmux -V': 127, 'jq --version': 127 },
      envPath: missingEnv,
      expected: [
        { tool: 'gh', message: 'gh is not on PATH' },
        { tool: 'ssh', message: 'ssh is not on PATH' },
        { tool: 'claude', message: 'claude is not on PATH' },
        { tool: 'git', message: 'git is not on PATH' },
        { tool: 'tmux', message: 'tmux is not on PATH' },
        { tool: 'jq', message: 'jq is not on PATH' },
        { tool: 'jira-env', message: `Jira credentials file ${missingEnv} does not exist` },
      ],
    },
  ])('reports $name', async ({ codes, vmCodes, envPath, expected }) => {
    // given
    const run = fakeRunner(codes);

    // when
    const problems = await runPreflight(run, remoteRunner(vmCodes), home, envPath, []);

    // then
    expect(problems).toEqual(expected);
  });

  test('logs each problem at warn', async () => {
    // given
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

    // when
    await runPreflight(fakeRunner({}), remoteRunner({ 'claude --version': 127 }), home, missingEnv, [], logger);

    // then
    expect(logger.warn.mock.calls).toEqual([
      ['preflight', 'problem', { tool: 'claude', message: 'claude is not on PATH' }],
      ['preflight', 'problem', { tool: 'jira-env', message: `Jira credentials file ${missingEnv} does not exist` }],
    ]);
  });

  test('logs passed when there are no problems', async () => {
    // given
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

    // when
    await runPreflight(fakeRunner({}), remoteRunner(), home, presentEnv, [], logger);

    // then
    expect(logger.info).toHaveBeenCalledWith('preflight', 'passed');
    expect(logger.warn).not.toHaveBeenCalled();
  });

  test('reports a tool it could not check because the VM is unreachable', async () => {
    // given
    const remote = fakeRemoteRunner({ exec: vi.fn().mockRejectedValue(new Error('link down')) });

    // when
    const problems = await runPreflight(fakeRunner({}), remote, home, presentEnv, []);

    // then
    expect(problems).toEqual(
      ['claude', 'git', 'tmux', 'jq'].map((tool) => ({ tool, message: `checking ${tool} in the VM: link down` })),
    );
  });

  test('reports why ssh could not reach the VM', async () => {
    // given
    const exec = vi.fn().mockResolvedValue({ code: 255, stdout: '', stderr: 'Connection refused\n' });
    const remote = fakeRemoteRunner({ exec, readFile: vi.fn().mockResolvedValue(Buffer.from('{}')) });

    // when
    const problems = await runPreflight(fakeRunner({}), remote, home, presentEnv, []);

    // then
    expect(problems).toEqual(
      ['claude', 'git', 'tmux', 'jq'].map((tool) => ({
        tool,
        message: `checking ${tool} in the VM: Connection refused`,
      })),
    );
  });

  test('checks claude, git, tmux and jq in the VM and gh and ssh on the desktop', async () => {
    // given
    const desktop: string[] = [];
    const run: Runner = (cmd, args) => {
      desktop.push(`${cmd} ${args.join(' ')}`);
      return Promise.resolve({ code: 0, stdout: '', stderr: '' });
    };
    const exec = vi.fn<(cmd: string[]) => Promise<{ code: number; stdout: string; stderr: string }>>(() =>
      Promise.resolve({ code: 0, stdout: '', stderr: '' }),
    );
    const remote = fakeRemoteRunner({ exec, readFile: vi.fn().mockResolvedValue(Buffer.from('{}')) });

    // when
    await runPreflight(run, remote, home, presentEnv, []);

    // then
    expect(desktop).toEqual(['gh --version', 'ssh -V', 'gh auth status']);
    expect(exec.mock.calls.map(([cmd]) => cmd)).toEqual([
      ['claude', '--version'],
      ['git', '--version'],
      ['tmux', '-V'],
      ['jq', '--version'],
    ]);
  });
});

describe('runPreflight claude trust', () => {
  const trusted = '/work/trusted';
  const untrusted = '/work/untrusted';
  const absent = '/work/absent';
  const parent = '/work/parent';
  const child = '/work/parent/child';
  const contents = JSON.stringify({
    projects: {
      [trusted]: { hasTrustDialogAccepted: true },
      [untrusted]: { hasTrustDialogAccepted: false },
      [parent]: { hasTrustDialogAccepted: true },
    },
  });
  const message = (plannerDir: string) =>
    `trusting folder: ${plannerDir} is not trusted by Claude, run claude there once and choose Yes`;

  test.each<{ name: string; contents: string | null; plannerDirs: string[]; untrustedDirs: string[] }>([
    { name: 'trusted dir', contents, plannerDirs: [trusted], untrustedDirs: [] },
    { name: 'untrusted dir', contents, plannerDirs: [untrusted], untrustedDirs: [untrusted] },
    { name: 'dir missing from the file', contents, plannerDirs: [absent], untrustedDirs: [absent] },
    { name: 'missing file', contents: null, plannerDirs: [trusted, untrusted], untrustedDirs: [trusted, untrusted] },
    { name: 'unparsable file', contents: '{', plannerDirs: [trusted, untrusted], untrustedDirs: [trusted, untrusted] },
    { name: 'trusted parent with untrusted child', contents, plannerDirs: [child], untrustedDirs: [child] },
    { name: 'no projects configured', contents, plannerDirs: [], untrustedDirs: [] },
    {
      name: 'mixed dirs in config order',
      contents,
      plannerDirs: [untrusted, trusted, absent],
      untrustedDirs: [untrusted, absent],
    },
    { name: 'file without projects', contents: '{}', plannerDirs: [trusted], untrustedDirs: [trusted] },
    { name: 'null projects', contents: '{"projects":null}', plannerDirs: [trusted], untrustedDirs: [trusted] },
    { name: 'non-object root', contents: '[]', plannerDirs: [trusted], untrustedDirs: [trusted] },
    {
      name: 'non-object entry',
      contents: JSON.stringify({ projects: { [trusted]: true } }),
      plannerDirs: [trusted],
      untrustedDirs: [trusted],
    },
    {
      name: 'entry without the trust flag',
      contents: JSON.stringify({ projects: { [trusted]: {} } }),
      plannerDirs: [trusted],
      untrustedDirs: [trusted],
    },
    {
      name: 'truthy flag that is not true',
      contents: JSON.stringify({ projects: { [trusted]: { hasTrustDialogAccepted: 'yes' } } }),
      plannerDirs: [trusted],
      untrustedDirs: [trusted],
    },
  ])('reports $name', async ({ contents, plannerDirs, untrustedDirs }) => {
    // given
    const remote = remoteRunner({}, contents);

    // when
    const problems = await runPreflight(fakeRunner({}), remote, home, presentEnv, plannerDirs);

    // then
    expect(problems).toEqual(untrustedDirs.map((d) => ({ tool: 'claude-trust', message: message(d) })));
  });

  test('reads trust from the VM home folder', async () => {
    // given
    const readFile = vi.fn().mockResolvedValue(Buffer.from(contents));
    const remote = fakeRemoteRunner({ exec: vi.fn().mockResolvedValue({ code: 0, stdout: '', stderr: '' }), readFile });

    // when
    await runPreflight(fakeRunner({}), remote, home, presentEnv, [trusted]);

    // then
    expect(readFile).toHaveBeenCalledWith('/home/dev/.claude.json');
  });

  test('logs each untrusted dir at warn', async () => {
    // given
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

    // when
    await runPreflight(fakeRunner({}), remoteRunner({}, contents), home, presentEnv, [untrusted], logger);

    // then
    expect(logger.warn.mock.calls).toEqual([
      ['preflight', 'problem', { tool: 'claude-trust', message: message(untrusted) }],
    ]);
    expect(logger.info).not.toHaveBeenCalled();
  });
});

describe('defaultRunner', () => {
  afterEach(() => {
    timeout.ms = 30_000;
  });

  test.each([
    { name: 'success', cmd: process.execPath, args: ['-e', 'process.stdout.write("ok")'], code: 0, stdout: 'ok' },
    { name: 'exit code', cmd: process.execPath, args: ['-e', 'process.exit(3)'], code: 3, stdout: '' },
    { name: 'missing command', cmd: join(dir, 'no-such-command'), args: [], code: 127, stdout: '' },
  ])('reports $name', async ({ cmd, args, code, stdout }) => {
    // given
    const run = defaultRunner;

    // when
    const result = await run(cmd, args);

    // then
    expect(result).toMatchObject({ code, stdout });
  });

  test('stops a command that runs past the timeout', async () => {
    // given
    const run = defaultRunner;

    // when
    const result = await run(process.execPath, ['-e', 'setTimeout(() => undefined, 5000)'], undefined, 50);

    // then
    expect(result.code).not.toBe(0);
    expect(result.stderr).toBe('timing out after 50ms');
  });

  test('stops a command after the command timeout when none is given', async () => {
    // given
    timeout.ms = 50;
    const run = defaultRunner;

    // when
    const result = await run(process.execPath, ['-e', 'setTimeout(() => undefined, 5000)']);

    // then
    expect(result.code).not.toBe(0);
    expect(result.stderr).toBe('timing out after 50ms');
  });

  test('runs in the given working directory', async () => {
    // given
    const run = defaultRunner;

    // when
    const result = await run(process.execPath, ['-e', 'process.stdout.write(process.cwd())'], dir);

    // then
    expect(result).toMatchObject({ code: 0, stdout: dir });
  });
});
