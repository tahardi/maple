import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { MapleConfig } from '@shared/types/config/mapleConfig';
import type { TabState } from '@shared/types/tabs/tabState';
import { fakeRunnerPty, type FakePty } from '@main/testing/fakeSpawn';
import { tmuxArgs } from '../tmux';
import { ClaudeProcesses } from './ClaudeProcesses';
import { fakeRunner } from '@main/testing/fakeRunner';
import type { DesktopHooks } from '../hooks/desktopHooks';

const config: MapleConfig = {
  worktreesDir: '/tmp/wts',
  notifications: true,
  backgroundWaitMinutes: 15,
  limitRetryMinutes: 15,
  limitGiveUpHours: 3,
  eventKeepDays: 365,
  eventMaxMegabytes: 200,
  stateBackups: 3,
  startAtOnce: 4,
  startGapSeconds: 90,
  maxWorking: 8,
  maxLoadPerCore: 0.8,
  minFreeMegabytes: 2048,
  projects: [
    {
      name: 'Dig Days',
      jiraKey: 'DIG',
      jiraBoardId: 1,
      plannerDir: '/tmp/dig-days',
      repo: 'tahardi/dig-days',
      otherRepos: [],
    },
  ],
  actions: [],
  remote: null,
  transcribers: [],
};

const base = ['--dangerously-skip-permissions'];

function tab(kind: TabState['kind'], projectKey = 'DIG'): TabState {
  const cardKey = kind === 'card' ? 'DIG-44' : null;
  return { id: 't1', projectKey, kind, cardKey, sessionId: 's1', worktreePath: null, worktreePaths: [] };
}

const desktopHooks: DesktopHooks = {
  file: '/tmp/maple/hooksFile.json',
  events: '/tmp/maple/hooks.jsonl',
  reviewsDir: '/tmp/maple/reviews',
};

function setup(
  current: MapleConfig = config,
  hooks: DesktopHooks | null = null,
  saveVaultDir: () => string = () => '/tmp/vault',
) {
  const ptys: FakePty[] = [];
  const spawnFn = fakeRunnerPty(ptys);
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const endTmux = vi.fn<(name: string) => Promise<void>>().mockResolvedValue(undefined);
  const reconnect = vi.fn<() => Promise<boolean>>().mockResolvedValue(true);
  const processes = new ClaudeProcesses({
    config: () => current,
    reconnect,
    tmuxConf: '/home/dev/.xena/maple-tmux.conf',
    endTmux,
    runner: fakeRunner({ spawnPty: spawnFn }),
    home: '/home/dev',
    hooks,
    saveVaultDir,
    logger,
  });
  return { processes, ptys, spawnFn, logger, endTmux, reconnect };
}

describe('ClaudeProcesses', () => {
  let dir = '';

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'maple-claude-processes-'));
    vi.stubEnv('MAPLE_CONFIG_DIR', dir);
    desktopHooks.file = join(dir, 'hooksFile.json');
    config.worktreesDir = join(dir, 'wts');
    await mkdir(join(config.worktreesDir, 'a'), { recursive: true });
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true, maxRetries: 5 });
  });

  test('launch points the vault gateway at the tab session', async () => {
    // given
    const { processes } = setup();

    // when
    processes.launch(tab('vault'), { resume: false, prompt: null });

    // then
    await vi.waitFor(async () => {
      expect(await readFile(join(dir, 'snapshots', 'session'), 'utf8')).toBe('s1\n');
    });
  });

  test('launch still starts the session when the pointer file cannot be written', async () => {
    // given
    const { processes, ptys, logger } = setup();
    await writeFile(join(dir, 'blocked'), '');
    vi.stubEnv('MAPLE_CONFIG_DIR', join(dir, 'blocked'));

    // when
    processes.launch(tab('card'), { resume: false, prompt: null });

    // then
    expect(ptys).toHaveLength(1);
    await vi.waitFor(() => {
      expect(logger.warn).toHaveBeenCalledWith(
        'vault',
        'failed',
        expect.objectContaining({ operation: 'setActiveSession' }),
      );
    });
  });

  test('launch spawns claude in tmux on the VM with a new session id and the prompt', () => {
    // given
    const { processes, ptys, spawnFn } = setup();
    const spawned = vi.fn();
    processes.on('spawn', spawned);
    // when
    processes.launch(tab('card'), { resume: false, prompt: '/card DIG-44' });
    // then
    const env = {
      MAPLE_TAB_ID: 't1',
      MAPLE_HOOKS_FILE: '/home/dev/.xena/hooks.jsonl',
      MAPLE_REVIEWS_DIR: '/home/dev/.local/state/maple/reviews',
    };
    const claude = ['claude', ...base, '--session-id', 's1', '/card DIG-44'];
    expect(vi.mocked(spawnFn).mock.calls[0][0]).toEqual([
      'tmux',
      ...tmuxArgs('maple-t1', '/home/dev/.xena/maple-tmux.conf', '/tmp/dig-days', env, claude),
    ]);
    expect(ptys[0].options).toEqual({ cwd: '/tmp/dig-days', cols: 120, rows: 40, env: {} });
    expect(spawned).toHaveBeenCalledWith('t1', true, false);
    expect(processes.isAlive('t1')).toBe(true);
  });

  test('launch with resume always passes --resume', () => {
    // given
    const { processes, ptys, spawnFn } = setup();
    const spawned = vi.fn();
    processes.on('spawn', spawned);
    // when
    processes.launch(tab('planner'), { resume: true, prompt: null });
    // then
    expect(ptys[0].args.slice(-2)).toEqual(['--resume', 's1']);
    expect(spawnFn).toHaveBeenCalledTimes(1);
    expect(spawned).toHaveBeenCalledWith('t1', false, true);
  });

  test.each([
    { kind: 'card' as const, hooks: null },
    { kind: 'vault' as const, hooks: null },
    { kind: 'card' as const, hooks: desktopHooks },
    { kind: 'vault' as const, hooks: desktopHooks },
  ])('launch gives no MAPLE_FINDINGS_DIR to a $kind tab with hooks $hooks', ({ kind, hooks }) => {
    // given
    const { processes, ptys } = setup(config, hooks);
    // when
    processes.launch(tab(kind), { resume: false, prompt: null });
    // then
    const assignments = ptys[0].args.filter((arg) => arg.startsWith('MAPLE_FINDINGS_DIR='));
    expect(assignments).toEqual([]);
  });

  test.each([
    { kind: 'card' as const, hooks: null, want: '/home/dev/.local/state/maple/reviews' },
    { kind: 'card' as const, hooks: desktopHooks, want: '/tmp/maple/reviews' },
    { kind: 'vault' as const, hooks: null, want: undefined },
    { kind: 'vault' as const, hooks: desktopHooks, want: undefined },
    { kind: 'planner' as const, hooks: null, want: undefined },
    { kind: 'planner' as const, hooks: desktopHooks, want: undefined },
  ])('launch gives MAPLE_REVIEWS_DIR to a $kind tab with hooks $hooks: $want', ({ kind, hooks, want }) => {
    // given
    const { processes, ptys } = setup(config, hooks);
    // when
    processes.launch(tab(kind), { resume: false, prompt: null });
    // then
    const assignments = ptys[0].args.filter((arg) => arg.startsWith('MAPLE_REVIEWS_DIR='));
    expect(assignments).toEqual(want === undefined ? [] : [`MAPLE_REVIEWS_DIR=${want}`]);
  });

  test.each([
    { hooks: null, want: '/home/dev/.xena/hooks.jsonl' },
    { hooks: desktopHooks, want: '/tmp/maple/hooks.jsonl' },
  ])('launch gives MAPLE_HOOKS_FILE to a session with hooks $hooks: $want', ({ hooks, want }) => {
    // given
    const { processes, ptys } = setup(config, hooks);
    // when
    processes.launch(tab('vault'), { resume: false, prompt: null });
    // then
    const assignments = ptys[0].args.filter((arg) => arg.startsWith('MAPLE_HOOKS_FILE='));
    expect(assignments).toEqual([`MAPLE_HOOKS_FILE=${want}`]);
  });

  test.each([{ resume: false }, { resume: true }])(
    'launch without hooks passes no settings flag: resume $resume',
    ({ resume }) => {
      // given
      const { processes, ptys } = setup(config, null);
      // when
      processes.launch(tab('card'), { resume, prompt: null });
      // then
      const joined = ptys[0].args.join(' ');
      expect(joined).not.toContain('--settings');
    },
  );

  test.each([{ resume: false }, { resume: true }])(
    'launch with desktop hooks passes the hooks settings, events file, and desktop review drafts dir: resume $resume',
    ({ resume }) => {
      // given
      const { processes, spawnFn } = setup(config, desktopHooks);
      // when
      processes.launch(tab('card'), { resume, prompt: '/card DIG-44' });
      // then
      const env = {
        MAPLE_TAB_ID: 't1',
        MAPLE_HOOKS_FILE: '/tmp/maple/hooks.jsonl',
        MAPLE_REVIEWS_DIR: '/tmp/maple/reviews',
      };
      const claude = [
        'claude',
        '--dangerously-skip-permissions',
        '--settings',
        desktopHooks.file,
        resume ? '--resume' : '--session-id',
        's1',
        '/card DIG-44',
      ];
      expect(vi.mocked(spawnFn).mock.calls[0][0]).toEqual([
        'tmux',
        ...tmuxArgs('maple-t1', '/home/dev/.xena/maple-tmux.conf', '/tmp/dig-days', env, claude),
      ]);
    },
  );

  test('launch with desktop hooks denies writes to every worktree Claude folder before spawning', async () => {
    // given
    const { processes } = setup(config, desktopHooks);

    // when
    processes.launch(tab('card'), { resume: false, prompt: null });

    // then
    const parsed = JSON.parse(await readFile(desktopHooks.file, 'utf8')) as {
      sandbox: { filesystem: { denyWrite: string[] } };
    };
    expect(parsed.sandbox.filesystem.denyWrite).toEqual(
      expect.arrayContaining([join(config.worktreesDir, 'a', '.claude'), join(config.worktreesDir, 'a', '.mcp.json')]),
    );
  });

  test('launch with desktop hooks lets the sandbox write only the review drafts folder', async () => {
    // given
    const { processes } = setup(config, desktopHooks);

    // when
    processes.launch(tab('card'), { resume: false, prompt: null });

    // then
    const parsed = JSON.parse(await readFile(desktopHooks.file, 'utf8')) as {
      sandbox: { filesystem: { allowWrite: string[] } };
    };
    expect(parsed.sandbox.filesystem.allowWrite).toEqual([desktopHooks.reviewsDir]);
  });

  test('launch again covers a worktree created after the first launch', async () => {
    // given
    const { processes } = setup(config, desktopHooks);
    processes.launch(tab('card'), { resume: false, prompt: null });
    await mkdir(join(config.worktreesDir, 'b'));

    // when
    processes.launch(tab('card'), { resume: true, prompt: null });

    // then
    const parsed = JSON.parse(await readFile(desktopHooks.file, 'utf8')) as {
      sandbox: { filesystem: { denyWrite: string[] } };
    };
    expect(parsed.sandbox.filesystem.denyWrite).toEqual(
      expect.arrayContaining([join(config.worktreesDir, 'b', '.claude'), join(config.worktreesDir, 'b', '.mcp.json')]),
    );
  });

  test('launch refuses to start when the session settings cannot be written', async () => {
    // given
    await writeFile(join(dir, 'blocker'), 'x');
    const { processes, spawnFn } = setup(config, { ...desktopHooks, file: join(dir, 'blocker', 'hooksFile.json') });

    // when
    const launch = () => {
      processes.launch(tab('card'), { resume: false, prompt: null });
    };

    // then
    expect(launch).toThrow(/^writing session settings: /);
    expect(spawnFn).not.toHaveBeenCalled();
  });

  test('launch for an unknown project throws', () => {
    // given
    const { processes, spawnFn } = setup();
    // when
    const launch = () => {
      processes.launch(tab('card', 'NOPE'), { resume: false, prompt: null });
    };
    // then
    expect(launch).toThrow('starting session: unknown project NOPE');
    expect(spawnFn).not.toHaveBeenCalled();
  });

  test('launch on a vault tab starts in the VM home', () => {
    // given
    const { processes, ptys } = setup(config);
    // when
    processes.launch(tab('vault'), { resume: false, prompt: null });
    // then
    expect(ptys[0].options.cwd).toBe('/home/dev');
  });

  test('launch on a beta tab starts in the maple repo next to the worktrees dir', () => {
    // given
    const { processes, ptys } = setup({ ...config, worktreesDir: '/home/dev/Documents/code/wts' });
    // when
    processes.launch(tab('beta'), { resume: false, prompt: null });
    // then
    expect(ptys[0].options.cwd).toBe('/home/dev/Documents/code/maple');
  });

  test('launch of a new beta session passes its name', () => {
    // given
    const { processes, ptys } = setup();
    // when
    processes.launch({ ...tab('beta'), name: 'Beta: x' }, { resume: false, prompt: '/beta a b Beta: x' });
    // then
    expect(ptys[0].args.slice(-6)).toEqual([
      '--dangerously-skip-permissions',
      '--name',
      'Beta: x',
      '--session-id',
      's1',
      '/beta a b Beta: x',
    ]);
  });

  test('launch with resume passes no name', () => {
    // given
    const { processes, ptys } = setup();
    // when
    processes.launch({ ...tab('beta'), name: 'Beta: x' }, { resume: true, prompt: null });
    // then
    expect(ptys[0].args).not.toContain('--name');
    expect(ptys[0].args.slice(-2)).toEqual(['--resume', 's1']);
  });

  test('launch on a desktop vault tab starts in the default save vault', () => {
    // given
    const { processes, ptys } = setup(config, desktopHooks);
    // when
    processes.launch(tab('vault'), { resume: false, prompt: null });
    // then
    expect(ptys[0].options.cwd).toBe('/tmp/vault');
    expect(ptys[0].args[ptys[0].args.indexOf('-c') + 1]).toBe('/tmp/vault');
  });

  test('launch on a desktop vault tab without a default save vault throws', () => {
    // given
    const { processes, spawnFn } = setup(config, desktopHooks, () => {
      throw new Error("reading vaults: anchorhold is not installed or not on Maple's PATH");
    });
    // when
    const launch = () => {
      processes.launch(tab('vault'), { resume: false, prompt: null });
    };
    // then
    expect(launch).toThrow("starting session: reading vaults: anchorhold is not installed or not on Maple's PATH");
    expect(spawnFn).not.toHaveBeenCalled();
  });

  test('launch on a desktop planner tab starts in the planner dir', () => {
    // given
    const { processes, ptys } = setup(config, desktopHooks);
    // when
    processes.launch(tab('planner'), { resume: false, prompt: null });
    // then
    expect(ptys[0].options.cwd).toBe('/tmp/dig-days');
    expect(ptys[0].args[ptys[0].args.indexOf('-c') + 1]).toBe('/tmp/dig-days');
  });

  test('launch again kills the old pty and reattaches to the tmux session', () => {
    // given
    const { processes, ptys, endTmux } = setup();
    processes.launch(tab('card'), { resume: false, prompt: null });
    // when
    processes.launch(tab('card'), { resume: true, prompt: null });
    // then
    expect(ptys[0].killed).toBe(true);
    expect(ptys[1].args).toContain('maple-t1');
    expect(endTmux).not.toHaveBeenCalled();
  });

  test('write sends keystrokes and emits input', () => {
    // given
    const { processes, ptys } = setup();
    processes.launch(tab('card'), { resume: false, prompt: null });
    const input = vi.fn();
    const interrupt = vi.fn();
    processes.on('input', input);
    processes.on('interrupt', interrupt);
    // when
    processes.write('t1', 'x');
    // then
    expect(ptys[0].written).toEqual(['x']);
    expect(input).toHaveBeenCalledWith('t1');
    expect(interrupt).not.toHaveBeenCalled();
  });

  test.each([
    { name: 'Esc', key: '\x1b' },
    { name: 'Ctrl+C', key: '\x03' },
  ])('$name emits interrupt', ({ key }) => {
    // given
    const { processes } = setup();
    processes.launch(tab('card'), { resume: false, prompt: null });
    const interrupt = vi.fn();
    processes.on('interrupt', interrupt);
    // when
    processes.write('t1', key);
    // then
    expect(interrupt).toHaveBeenCalledWith('t1');
  });

  test('sendPrompt writes the text, then a carriage return 100 ms later', () => {
    // given
    vi.useFakeTimers();
    const { processes, ptys, logger } = setup();
    processes.launch(tab('card'), { resume: false, prompt: null });
    // when
    processes.sendPrompt('t1', 'hi');
    // then
    expect(ptys[0].written).toEqual(['hi']);
    expect(logger.info).toHaveBeenCalledWith('session', 'prompt sent', { tabId: 't1', length: 2 });
    vi.advanceTimersByTime(99);
    expect(ptys[0].written).toEqual(['hi']);
    vi.advanceTimersByTime(1);
    expect(ptys[0].written).toEqual(['hi', '\r']);
  });

  test('sendPrompt sends no carriage return when the session exits before 100 ms', () => {
    // given
    vi.useFakeTimers();
    const { processes, ptys } = setup();
    processes.launch(tab('card'), { resume: false, prompt: null });
    processes.sendPrompt('t1', 'hi');
    // when
    ptys[0].emitExit(0);
    vi.advanceTimersByTime(100);
    // then
    expect(ptys[0].written).toEqual(['hi']);
  });

  test('launch again starts the new pty at the last size the window sent', () => {
    // given
    const { processes, ptys } = setup();
    processes.launch(tab('card'), { resume: false, prompt: null });
    processes.resize('t1', 200, 60);
    // when
    processes.launch(tab('card'), { resume: true, prompt: null });
    // then
    expect(ptys[1].options).toMatchObject({ cols: 200, rows: 60 });
  });

  test('launch after kill keeps the last size the window sent', async () => {
    // given
    const { processes, ptys } = setup();
    processes.launch(tab('card'), { resume: false, prompt: null });
    processes.resize('t1', 200, 60);
    await processes.kill('t1');
    // when
    processes.launch(tab('card'), { resume: false, prompt: null });
    // then
    expect(ptys[1].options).toMatchObject({ cols: 200, rows: 60 });
  });

  test('launch after forget starts the new pty at the default size', async () => {
    // given
    const { processes, ptys } = setup();
    processes.launch(tab('card'), { resume: false, prompt: null });
    processes.resize('t1', 200, 60);
    await processes.kill('t1');
    processes.forget('t1');
    // when
    processes.launch(tab('card'), { resume: false, prompt: null });
    // then
    expect(ptys[1].options).toMatchObject({ cols: 120, rows: 40 });
  });

  test('resize ignores sizes below 1', () => {
    // given
    const { processes, ptys } = setup();
    processes.launch(tab('card'), { resume: false, prompt: null });
    // when
    processes.resize('t1', 0, 24);
    processes.resize('t1', 80, 0);
    processes.resize('t1', 80, 24);
    // then
    expect(ptys[0].resized).toEqual([[80, 24]]);
  });

  test('write after exit leaves the dead pty alone', () => {
    // given
    const { processes, ptys } = setup();
    processes.launch(tab('card'), { resume: false, prompt: null });
    const exit = vi.fn();
    processes.on('exit', exit);
    ptys[0].emitExit(1);
    // when
    processes.write('t1', 'x');
    // then
    expect(exit).toHaveBeenCalledWith('t1', 1);
    expect(processes.isAlive('t1')).toBe(false);
    expect(ptys[0].written).toEqual([]);
  });

  test('backlog keeps the last 200,000 characters of output', () => {
    // given
    const { processes, ptys } = setup();
    processes.launch(tab('card'), { resume: false, prompt: null });
    const data = vi.fn();
    processes.on('data', data);
    // when
    ptys[0].emitData('a'.repeat(150_000));
    ptys[0].emitData('b'.repeat(100_000));
    // then
    expect(data).toHaveBeenLastCalledWith('t1', 'b'.repeat(100_000));
    expect(processes.backlog('t1')).toBe('a'.repeat(100_000) + 'b'.repeat(100_000));
  });

  test('planner output split across chunks emits batch once', () => {
    // given
    const { processes, ptys } = setup();
    processes.launch(tab('planner'), { resume: false, prompt: null });
    const batch = vi.fn();
    processes.on('batch', batch);
    // when
    ptys[0].emitData('\x1b[32mMAPLE-BATCH: DI');
    ptys[0].emitData('G-1, DIG-2\x1b[0m\r\n');
    // then
    expect(batch).toHaveBeenCalledTimes(1);
    expect(batch).toHaveBeenCalledWith('DIG', ['DIG-1', 'DIG-2']);
  });

  test('planner mark lines emit one triage mark each', () => {
    // given
    const { processes, ptys } = setup();
    processes.launch(tab('planner'), { resume: false, prompt: null });
    const triage = vi.fn();
    processes.on('triage', triage);
    // when
    ptys[0].emitData('\x1b[1mMAPLE-REWORK: DIG-1\x1b[0m\r\nMAPLE-DROP: DI');
    ptys[0].emitData('G-2\r\n');
    // then
    expect(triage.mock.calls).toEqual([
      ['DIG', { kind: 'rework', key: 'DIG-1' }],
      ['DIG', { kind: 'drop', key: 'DIG-2' }],
    ]);
  });

  test('exit of a replaced pty emits nothing', () => {
    // given
    const { processes, ptys } = setup();
    processes.launch(tab('card'), { resume: false, prompt: null });
    processes.launch(tab('card'), { resume: true, prompt: null });
    const exit = vi.fn();
    processes.on('exit', exit);
    // when
    ptys[0].emitExit(1);
    // then
    expect(exit).not.toHaveBeenCalled();
    expect(processes.isAlive('t1')).toBe(true);
  });

  test('kill kills the pty and ends the tab tmux session', async () => {
    // given
    const { processes, ptys, endTmux } = setup();
    processes.launch(tab('card'), { resume: false, prompt: null });
    ptys[0].emitData('hello');
    // when
    await processes.kill('t1');
    // then
    expect(ptys[0].killed).toBe(true);
    expect(endTmux).toHaveBeenCalledWith('maple-t1');
    expect(processes.isAlive('t1')).toBe(false);
    expect(processes.backlog('t1')).toBe('');
  });

  test('killAll kills the ptys and leaves the tmux sessions running', () => {
    // given
    const { processes, ptys, endTmux } = setup();
    processes.launch(tab('card'), { resume: false, prompt: null });
    // when
    processes.killAll();
    // then
    expect(ptys[0].killed).toBe(true);
    expect(endTmux).not.toHaveBeenCalled();
  });

  test('an ssh pty that exits with 255 reattaches after five seconds, three times, then reports the exit', async () => {
    // given
    vi.useFakeTimers();
    const { processes, ptys, logger, reconnect } = setup();
    const exit = vi.fn();
    processes.on('exit', exit);
    processes.launch(tab('card'), { resume: false, prompt: '/card DIG-44' });
    // when
    for (let attempt = 1; attempt <= 3; attempt++) {
      ptys[attempt - 1].emitExit(255);
      await vi.advanceTimersByTimeAsync(4999);
      expect(ptys).toHaveLength(attempt);
      await vi.advanceTimersByTimeAsync(1);
      expect(reconnect).toHaveBeenCalledTimes(attempt);
      // then
      expect(ptys).toHaveLength(attempt + 1);
      expect(ptys[attempt].args).toContain('maple-t1');
      expect(ptys[attempt].args.slice(-2)).toEqual(['--resume', 's1']);
      expect(logger.warn).toHaveBeenCalledWith('session', 'ssh lost, reattaching', { tabId: 't1', attempt });
      expect(exit).not.toHaveBeenCalled();
    }
    ptys[3].emitExit(255);
    await vi.advanceTimersByTimeAsync(5000);
    expect(ptys).toHaveLength(4);
    expect(exit).toHaveBeenCalledWith('t1', 255);
    expect(processes.isAlive('t1')).toBe(false);
  });

  test('output from the session resets the reattach count', async () => {
    // given
    vi.useFakeTimers();
    const { processes, ptys } = setup();
    const exit = vi.fn();
    processes.on('exit', exit);
    processes.launch(tab('card'), { resume: false, prompt: null });
    ptys[0].emitExit(255);
    await vi.advanceTimersByTimeAsync(5000);
    await vi.advanceTimersByTimeAsync(10_000);
    ptys[1].emitData('x');
    // when
    for (let i = 1; i <= 3; i++) {
      ptys[i].emitExit(255);
      await vi.advanceTimersByTimeAsync(5000);
    }
    // then
    expect(ptys).toHaveLength(5);
    expect(exit).not.toHaveBeenCalled();
  });

  test('the error a failed launch prints does not reset the reattach count', async () => {
    // given
    vi.useFakeTimers();
    const { processes, ptys } = setup();
    const exit = vi.fn();
    processes.on('exit', exit);
    processes.launch(tab('card'), { resume: false, prompt: null });
    // when
    for (let i = 0; i < 3; i++) {
      ptys[i].emitExit(255);
      await vi.advanceTimersByTimeAsync(5000);
      ptys[i + 1].emitData('ssh: connect to host 192.168.150.10 port 22: No route to host');
    }
    ptys[3].emitExit(255);
    await vi.advanceTimersByTimeAsync(5000);
    // then
    expect(exit).toHaveBeenCalledWith('t1', 255);
    expect(ptys).toHaveLength(4);
  });

  test('a reattach while the link is down counts as a try and spawns nothing', async () => {
    // given
    vi.useFakeTimers();
    const { processes, ptys, reconnect, logger } = setup();
    reconnect.mockResolvedValue(false);
    const exit = vi.fn();
    processes.on('exit', exit);
    processes.launch(tab('card'), { resume: false, prompt: null });
    // when
    ptys[0].emitExit(255);
    await vi.advanceTimersByTimeAsync(5000);
    await vi.advanceTimersByTimeAsync(5000);
    await vi.advanceTimersByTimeAsync(5000);
    // then
    expect(ptys).toHaveLength(1);
    expect(reconnect).toHaveBeenCalledTimes(3);
    for (const attempt of [1, 2, 3]) {
      expect(logger.warn).toHaveBeenCalledWith('session', 'link down, not relaunching', { tabId: 't1', attempt });
    }
    expect(exit).toHaveBeenCalledWith('t1', 255);
    expect(processes.isAlive('t1')).toBe(false);
  });

  test('a link that comes back partway through the tries relaunches the session', async () => {
    // given
    vi.useFakeTimers();
    const { processes, ptys, reconnect, logger } = setup();
    reconnect.mockResolvedValueOnce(false).mockResolvedValue(true);
    const exit = vi.fn();
    processes.on('exit', exit);
    processes.launch(tab('card'), { resume: false, prompt: null });
    // when
    ptys[0].emitExit(255);
    await vi.advanceTimersByTimeAsync(5000);
    await vi.advanceTimersByTimeAsync(5000);
    // then
    expect(ptys).toHaveLength(2);
    expect(ptys[1].args.slice(-2)).toEqual(['--resume', 's1']);
    expect(logger.warn).toHaveBeenCalledWith('session', 'link down, not relaunching', { tabId: 't1', attempt: 1 });
    expect(logger.warn).not.toHaveBeenCalledWith('session', 'link down, not relaunching', {
      tabId: 't1',
      attempt: 2,
    });
    expect(exit).not.toHaveBeenCalled();
  });

  test('a resumed session that exits at once starts fresh instead of reporting a failed resume', async () => {
    // given
    vi.useFakeTimers();
    const { processes, ptys, logger } = setup();
    const exit = vi.fn();
    processes.on('exit', exit);
    processes.launch(tab('planner'), { resume: true, prompt: null });
    // when
    await vi.advanceTimersByTimeAsync(400);
    ptys[0].emitExit(0);
    // then
    expect(exit).not.toHaveBeenCalled();
    expect(ptys).toHaveLength(2);
    expect(ptys[1].args.slice(-2)).toEqual(['--session-id', 's1']);
    expect(logger.warn).toHaveBeenCalledWith('session', 'resume found no conversation, starting fresh', {
      tabId: 't1',
      code: 0,
    });
  });

  test('a fresh start whose project is gone reports the exit instead of throwing', async () => {
    // given
    vi.useFakeTimers();
    const current = { ...config };
    const { processes, ptys, logger } = setup(current);
    const exit = vi.fn();
    processes.on('exit', exit);
    processes.launch(tab('planner'), { resume: true, prompt: null });
    current.projects = [];
    await vi.advanceTimersByTimeAsync(400);
    // when
    ptys[0].emitExit(0);
    // then
    expect(exit).toHaveBeenCalledWith('t1', 0);
    expect(processes.isAlive('t1')).toBe(false);
    expect(logger.warn).toHaveBeenCalledWith('session', 'failed', {
      operation: 'startFresh',
      tabId: 't1',
      error: 'starting session: unknown project DIG',
    });
  });

  test('a fresh start that also exits at once is reported', async () => {
    // given
    vi.useFakeTimers();
    const { processes, ptys } = setup();
    const exit = vi.fn();
    processes.on('exit', exit);
    processes.launch(tab('planner'), { resume: true, prompt: null });
    await vi.advanceTimersByTimeAsync(400);
    ptys[0].emitExit(0);
    // when
    await vi.advanceTimersByTimeAsync(400);
    ptys[1].emitExit(0);
    // then
    expect(exit).toHaveBeenCalledWith('t1', 0);
    expect(ptys).toHaveLength(2);
  });

  test.each([
    { name: 'an exit after the resume window', ms: 6000, code: 0, input: 'none', ptys: 1 },
    { name: 'a lost ssh link', ms: 400, code: 255, input: 'none', ptys: 2 },
    { name: 'an exit after the user typed', ms: 400, code: 0, input: 'write', ptys: 1 },
    { name: 'an exit after a prompt was sent', ms: 400, code: 0, input: 'prompt', ptys: 1 },
  ] as const)('$name does not start fresh', async ({ ms, code, input, ptys: want }) => {
    // given
    vi.useFakeTimers();
    const { processes, ptys } = setup();
    processes.launch(tab('planner'), { resume: true, prompt: null });
    await vi.advanceTimersByTimeAsync(ms);
    if (input === 'write') {
      processes.write('t1', 'x');
    }
    if (input === 'prompt') {
      processes.sendPrompt('t1', 'hi');
    }
    // when
    ptys[0].emitExit(code);
    await vi.advanceTimersByTimeAsync(5000);
    // then
    expect(ptys).toHaveLength(want);
    expect(ptys[want - 1].args.slice(-2)).toEqual(['--resume', 's1']);
  });

  test('an exit that is not 255 is reported at once', () => {
    // given
    vi.useFakeTimers();
    const { processes, ptys } = setup();
    const exit = vi.fn();
    processes.on('exit', exit);
    processes.launch(tab('card'), { resume: false, prompt: null });
    // when
    ptys[0].emitExit(1);
    vi.advanceTimersByTime(5000);
    // then
    expect(exit).toHaveBeenCalledWith('t1', 1);
    expect(ptys).toHaveLength(1);
  });

  test('kill during a reattach wait cancels the reattach', async () => {
    // given
    vi.useFakeTimers();
    const { processes, ptys } = setup();
    processes.launch(tab('card'), { resume: false, prompt: null });
    ptys[0].emitExit(255);
    // when
    await processes.kill('t1');
    await vi.advanceTimersByTimeAsync(5000);
    // then
    expect(ptys).toHaveLength(1);
  });

  test('killAll during a reattach wait cancels the reattach', async () => {
    // given
    vi.useFakeTimers();
    const { processes, ptys } = setup();
    processes.launch(tab('card'), { resume: false, prompt: null });
    ptys[0].emitExit(255);
    // when
    processes.killAll();
    await vi.advanceTimersByTimeAsync(5000);
    // then
    expect(ptys).toHaveLength(1);
  });

  test('kill while the reconnect waits for a touch cancels the reattach', async () => {
    // given
    vi.useFakeTimers();
    const { processes, ptys, reconnect } = setup();
    let touched: () => void = () => undefined;
    reconnect.mockReturnValue(
      new Promise<boolean>((resolve) => {
        touched = () => {
          resolve(true);
        };
      }),
    );

    processes.launch(tab('card'), { resume: false, prompt: null });
    ptys[0].emitExit(255);
    await vi.advanceTimersByTimeAsync(5000);
    // when
    await processes.kill('t1');
    touched();
    await vi.advanceTimersByTimeAsync(0);
    // then
    expect(ptys).toHaveLength(1);
  });

  test('killAll while the reconnect waits for a touch cancels the reattach', async () => {
    // given
    vi.useFakeTimers();
    const { processes, ptys, reconnect } = setup();
    let touched: () => void = () => undefined;
    reconnect.mockReturnValue(
      new Promise<boolean>((resolve) => {
        touched = () => {
          resolve(true);
        };
      }),
    );

    processes.launch(tab('card'), { resume: false, prompt: null });
    ptys[0].emitExit(255);
    await vi.advanceTimersByTimeAsync(5000);
    // when
    processes.killAll();
    touched();
    await vi.advanceTimersByTimeAsync(0);
    // then
    expect(ptys).toHaveLength(1);
  });

  test('a reconnect that fails is logged and nothing is relaunched', async () => {
    // given
    vi.useFakeTimers();
    const { processes, ptys, reconnect, logger } = setup();
    reconnect.mockRejectedValue(new Error('starting ssh master: timing out'));
    const exit = vi.fn();
    processes.on('exit', exit);
    processes.launch(tab('card'), { resume: false, prompt: null });
    // when
    ptys[0].emitExit(255);
    await vi.advanceTimersByTimeAsync(5000);
    await vi.advanceTimersByTimeAsync(5000);
    await vi.advanceTimersByTimeAsync(5000);
    // then
    expect(logger.warn).toHaveBeenCalledWith('session', 'failed', {
      operation: 'reconnect',
      tabId: 't1',
      error: 'starting ssh master: timing out',
    });
    expect(ptys).toHaveLength(1);
    expect(exit).toHaveBeenCalledWith('t1', 255);
  });

  test('input during a reattach wait does not reach the exited pty', async () => {
    // given
    vi.useFakeTimers();
    const { processes, ptys } = setup();
    processes.launch(tab('card'), { resume: false, prompt: null });
    ptys[0].emitExit(255);
    // when
    processes.write('t1', 'x');
    processes.resize('t1', 80, 24);
    processes.sendPrompt('t1', 'hi');
    await vi.advanceTimersByTimeAsync(100);
    // then
    expect(ptys[0].written).toEqual([]);
    expect(ptys[0].resized).toEqual([]);
  });

  test('a reattach whose project is gone reports the exit instead of throwing', async () => {
    // given
    vi.useFakeTimers();
    const current = { ...config };
    const { processes, ptys, logger } = setup(current);
    const exit = vi.fn();
    processes.on('exit', exit);
    processes.launch(tab('card'), { resume: false, prompt: null });
    current.projects = [];
    // when
    ptys[0].emitExit(255);
    await vi.advanceTimersByTimeAsync(5000);
    // then
    expect(exit).toHaveBeenCalledWith('t1', 255);
    expect(processes.isAlive('t1')).toBe(false);
    expect(logger.warn).toHaveBeenCalledWith('session', 'failed', {
      operation: 'reattach',
      tabId: 't1',
      error: 'starting session: unknown project DIG',
    });
  });
});
