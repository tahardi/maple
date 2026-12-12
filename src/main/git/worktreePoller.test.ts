import { existsSync, mkdirSync, mkdtempSync, rmSync, unlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { LocalRunner } from '@main/remote/localRunner';
import type { ExecResult } from '@main/remote/runner';
import { LINK_DOWN } from '@main/remote/sshRunner';
import { fakeRunner } from '@main/testing/fakeRunner';
import { buildRepo, gitIn, linkOutput, markPartialClone } from './testRepo';
import { pollWorktree, pollWorktrees, WATCH_SCRIPT } from './worktreePoller';

function result(stdout: string, code = 0): ExecResult {
  return { stdout, stderr: '', code };
}

const LINK = result(linkOutput('/home/dev/wts/x', '/home/dev/repo/.git/worktrees/x', '/home/dev/repo'));

function linked(...results: ExecResult[]): ExecResult[] {
  return results.flatMap((next) => [LINK, next]);
}

function queued(...results: ExecResult[]) {
  const exec = vi.fn<(cmd: string[], opts?: { cwd?: string }) => Promise<ExecResult>>();
  for (const next of results) {
    exec.mockResolvedValueOnce(next);
  }
  return exec;
}

describe('pollWorktree', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('calls onChange when the status output changes', async () => {
    // given
    const exec = queued(...linked(result('a'), result('a'), result('b')));
    const onChange = vi.fn();

    // when
    pollWorktree(fakeRunner({ exec }), '/home/dev/wts/x', onChange);
    await vi.advanceTimersByTimeAsync(4000);

    // then
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(exec).toHaveBeenCalledTimes(6);
    expect(exec).toHaveBeenCalledWith(
      [
        'env',
        'GIT_DIR=/home/dev/repo/.git/worktrees/x',
        'GIT_COMMON_DIR=/home/dev/repo/.git',
        'GIT_WORK_TREE=/home/dev/wts/x',
        'sh',
        '-c',
        WATCH_SCRIPT,
      ],
      { cwd: '/home/dev/wts/x' },
    );
  });

  test('does not call onChange on the first poll', async () => {
    // given
    const exec = queued(...linked(result('a')));
    const onChange = vi.fn();

    // when
    pollWorktree(fakeRunner({ exec }), '/home/dev/wts/x', onChange);
    await vi.advanceTimersByTimeAsync(0);

    // then
    expect(exec).toHaveBeenCalledTimes(2);
    expect(onChange).not.toHaveBeenCalled();
  });

  test.each([
    { name: 'a non-zero exit', fail: (exec: ReturnType<typeof queued>) => exec.mockResolvedValueOnce(result('', 128)) },
    { name: 'a rejection', fail: (exec: ReturnType<typeof queued>) => exec.mockRejectedValueOnce(new Error('ssh')) },
  ])('calls onChange when the first poll failed with $name and a later one succeeds', async ({ fail }) => {
    // given
    const exec = queued(LINK);
    fail(exec);
    exec.mockResolvedValueOnce(LINK).mockResolvedValueOnce(result('a'));
    const onChange = vi.fn();

    // when
    pollWorktree(fakeRunner({ exec }), '/home/dev/wts/x', onChange);
    await vi.advanceTimersByTimeAsync(2000);

    // then
    expect(exec).toHaveBeenCalledTimes(4);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  test('skips a tick while a poll is still running', async () => {
    // given
    const exec = vi.fn(() => new Promise<ExecResult>(() => undefined));
    const onChange = vi.fn();

    // when
    pollWorktree(fakeRunner({ exec }), '/home/dev/wts/x', onChange);
    await vi.advanceTimersByTimeAsync(6000);

    // then
    expect(exec).toHaveBeenCalledTimes(1);
  });

  test.each([
    {
      name: 'a non-zero exit',
      fail: (exec: ReturnType<typeof queued>) => exec.mockResolvedValueOnce(result('x', 128)),
    },
    { name: 'a rejection', fail: (exec: ReturnType<typeof queued>) => exec.mockRejectedValueOnce(new Error('ssh')) },
  ])('ignores $name and keeps polling', async ({ fail }) => {
    // given
    const exec = queued(...linked(result('a')), LINK);
    fail(exec);
    exec.mockResolvedValueOnce(LINK).mockResolvedValueOnce(result('a'));
    exec.mockResolvedValueOnce(LINK).mockResolvedValueOnce(result('b'));
    const onChange = vi.fn();

    // when
    pollWorktree(fakeRunner({ exec }), '/home/dev/wts/x', onChange);
    await vi.advanceTimersByTimeAsync(4000);

    // then
    expect(onChange).not.toHaveBeenCalled();

    // when
    await vi.advanceTimersByTimeAsync(2000);

    // then
    expect(exec).toHaveBeenCalledTimes(8);
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  test('stop ends polling', async () => {
    // given
    const exec = queued(...linked(result('a'), result('b')));
    const onChange = vi.fn();
    const stop = pollWorktree(fakeRunner({ exec }), '/home/dev/wts/x', onChange);
    await vi.advanceTimersByTimeAsync(0);

    // when
    stop();
    await vi.advanceTimersByTimeAsync(6000);

    // then
    expect(exec).toHaveBeenCalledTimes(2);
    expect(onChange).not.toHaveBeenCalled();
  });

  test('stop drops the result of a poll still running', async () => {
    // given
    let finish: (next: ExecResult) => void = () => undefined;
    const exec = queued(...linked(result('a')), LINK);
    exec.mockReturnValueOnce(
      new Promise<ExecResult>((resolve) => {
        finish = resolve;
      }),
    );
    const onChange = vi.fn();
    const stop = pollWorktree(fakeRunner({ exec }), '/home/dev/wts/x', onChange);
    await vi.advanceTimersByTimeAsync(2000);

    // when
    stop();
    finish(result('b'));
    await vi.advanceTimersByTimeAsync(0);

    // then
    expect(exec).toHaveBeenCalledTimes(4);
    expect(onChange).not.toHaveBeenCalled();
  });

  test('never runs the status script in a worktree whose link points outside its repo', async () => {
    // given
    const other = result(['/home/dev/wts/x', 'other', '', '', '', ''].join('\0'));
    const exec = vi.fn(() => Promise.resolve(other));
    const onChange = vi.fn();

    // when
    pollWorktree(fakeRunner({ exec }), '/home/dev/wts/x', onChange);
    await vi.advanceTimersByTimeAsync(4000);

    // then
    expect(exec).toHaveBeenCalledTimes(3);
    expect(exec).not.toHaveBeenCalledWith(expect.arrayContaining([WATCH_SCRIPT]), expect.anything());
    expect(onChange).not.toHaveBeenCalled();
  });

  test('calls onChange when the link is refused after a good poll and again when it is restored', async () => {
    // given
    const refused = result(['/home/dev/wts/x', 'other', '', '', '', ''].join('\0'));
    const exec = queued(LINK, result('a'), refused, LINK, result('a'));
    const onChange = vi.fn();

    // when
    pollWorktree(fakeRunner({ exec }), '/home/dev/wts/x', onChange);
    await vi.advanceTimersByTimeAsync(2000);

    // then
    expect(onChange).toHaveBeenCalledTimes(1);

    // when
    await vi.advanceTimersByTimeAsync(2000);

    // then
    expect(exec).toHaveBeenCalledTimes(5);
    expect(onChange).toHaveBeenCalledTimes(2);
  });

  test('a poll tick asks the VM for nothing while the link is down', async () => {
    // given
    const exec = vi.fn(() => Promise.reject(new Error(LINK_DOWN)));
    const onChange = vi.fn();
    const stop = pollWorktree(fakeRunner({ exec }), '/home/dev/wts/x', onChange);

    // when
    await vi.advanceTimersByTimeAsync(10_000);
    const stopping = (): void => {
      stop();
    };

    // then
    expect(stopping).not.toThrow();
    expect(onChange).not.toHaveBeenCalled();
    expect(exec).toHaveBeenCalledTimes(6);
  });
});

describe('pollWorktrees', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('calls onChange when a worktree appears', async () => {
    // given
    const exec = queued(result('a\0'), result('a\0b\0'));
    const onChange = vi.fn();

    // when
    pollWorktrees(fakeRunner({ exec }), '/home/dev/wts', onChange);
    await vi.advanceTimersByTimeAsync(5000);

    // then
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(exec).toHaveBeenCalledWith([
      'find',
      '/home/dev/wts',
      '-mindepth',
      '1',
      '-maxdepth',
      '1',
      '-type',
      'd',
      '-printf',
      '%f\\0',
    ]);
  });

  test('does not call onChange on the first poll', async () => {
    // given
    const exec = queued(result('a\0'));
    const onChange = vi.fn();

    // when
    pollWorktrees(fakeRunner({ exec }), '/home/dev/wts', onChange);
    await vi.advanceTimersByTimeAsync(0);

    // then
    expect(exec).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
  });
});

describe('WATCH_SCRIPT', () => {
  let root: string;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'maple-poll-'));
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    rmSync(root, { recursive: true, force: true });
  });

  test('never starts a fetch through the worktree ssh command in a partial clone', async () => {
    // given
    const worktree = buildRepo(root);
    const marker = join(root, 'ran');
    const ssh = join(root, 'fake-ssh.sh');
    writeFileSync(ssh, '#!/bin/sh\ntouch "' + marker + '"\nexit 1\n', { mode: 0o755 });
    markPartialClone(worktree, ssh);
    vi.stubEnv('GIT_SSH_COMMAND', undefined);

    // when
    const { code, stderr } = await new LocalRunner().exec(['sh', '-c', WATCH_SCRIPT], { cwd: worktree });

    // then
    expect(existsSync(marker)).toBe(false);
    expect(code).toBe(128);
    expect(stderr).toMatch(/bad tree object/);
    expect(stderr).not.toMatch(/Could not read from remote repository|git-upload-pack/);
  });

  test('exits 0 and stats the edited file while another file is deleted', async () => {
    // given
    const worktree = buildRepo(root);
    unlinkSync(join(worktree, 'del.txt'));
    writeFileSync(join(worktree, 'keep.txt'), 'a\nb\nc\nd\n');

    // when
    const { code, stdout } = await new LocalRunner().exec(['sh', '-c', WATCH_SCRIPT], { cwd: worktree });

    // then
    expect(code).toBe(0);
    expect(stdout).toMatch(/\d+ \d+\.\d+ keep\.txt/);
  });

  test.each([
    { name: 'an fsmonitor hook', config: (marker: string) => [['core.fsmonitor', `touch ${marker}`]] },
    {
      name: 'a clean filter',
      config: (marker: string) => [
        ['filter.evil.clean', `touch ${marker}; cat`],
        ['filter.evil.required', 'true'],
      ],
    },
    {
      name: "a clean filter whose name holds '='",
      filter: 'a=b',
      config: (marker: string) => [
        ['filter.a=b.clean', `touch ${marker}; cat`],
        ['filter.a=b.required', 'true'],
      ],
    },
  ])('never runs $name from the worktree config', async ({ config, filter = 'evil' }) => {
    // given
    const worktree = buildRepo(root);
    const marker = join(root, 'ran');
    for (const [key, value] of config(marker)) {
      gitIn(worktree, 'config', key, value);
    }
    writeFileSync(join(worktree, '.gitattributes'), `* filter=${filter}\n`);
    utimesSync(join(worktree, 'keep.txt'), new Date(), new Date(Date.now() + 5000));

    // when
    await new LocalRunner().exec(['sh', '-c', WATCH_SCRIPT], { cwd: worktree });

    // then
    expect(existsSync(marker)).toBe(false);
  });

  test('never runs a clean filter from a submodule config', async () => {
    // given
    const worktree = buildRepo(root);
    const sub = join(root, 'sub');
    mkdirSync(sub);
    gitIn(sub, 'init', '-b', 'main');
    writeFileSync(join(sub, 's.txt'), 's\n');
    gitIn(sub, 'add', '.');
    gitIn(sub, 'commit', '-m', 'sub');
    gitIn(worktree, '-c', 'protocol.file.allow=always', 'submodule', 'add', sub, 'sub');
    const marker = join(root, 'ran');
    gitIn(join(worktree, 'sub'), 'config', 'filter.evil.clean', `touch ${marker}; cat`);
    writeFileSync(join(worktree, 'sub', '.gitattributes'), '* filter=evil\n');
    utimesSync(join(worktree, 'sub', 's.txt'), new Date(), new Date(Date.now() + 5000));

    // when
    await new LocalRunner().exec(['sh', '-c', WATCH_SCRIPT], { cwd: worktree });

    // then
    expect(existsSync(marker)).toBe(false);
  });

  test('never runs a hook when status refreshes the index', async () => {
    // given
    const worktree = buildRepo(root);
    const hooks = join(root, 'hooks');
    const marker = join(root, 'ran');
    mkdirSync(hooks);
    writeFileSync(join(hooks, 'post-index-change'), `#!/bin/sh\ntouch ${marker}\n`, { mode: 0o755 });
    gitIn(worktree, 'config', 'core.hooksPath', hooks);
    utimesSync(join(worktree, 'keep.txt'), new Date(), new Date(Date.now() + 5000));

    // when
    await new LocalRunner().exec(['sh', '-c', WATCH_SCRIPT], { cwd: worktree });

    // then
    expect(existsSync(marker)).toBe(false);
  });
});
