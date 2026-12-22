import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Runner } from '@main/app/preflight';
import type { WorktreePlan } from '@main/git/cardWorktree/worktreePlan';
import { hostInstructions, INSTALL_TIMEOUT_MS } from './hostInstructions';

const SHA = 'b'.repeat(40);
const ready = () => Promise.resolve(false);

function runner(code = 0, stderr = '') {
  return vi.fn<Runner>(() => Promise.resolve({ code, stdout: '', stderr }));
}

describe('hostInstructions', () => {
  let home: string;

  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), 'maple-host-instructions-'));
  });

  afterEach(async () => {
    await rm(home, { recursive: true, force: true });
  });

  test('installVibe fetches vibe, then installs that commit from the dotclaude vibe worktree', async () => {
    // given
    const run = runner();
    const target = hostInstructions(run, () => '~/Documents/code/wts', home, ready);
    // when
    await target.installVibe(SHA);
    // then
    const worktree = `${home}/Documents/code/wts/dotclaude-vibe`;
    expect(run.mock.calls).toEqual([
      ['git', ['-C', worktree, 'fetch', 'origin', 'vibe'], undefined, INSTALL_TIMEOUT_MS],
      [
        'bash',
        [`${home}/Documents/code/dotclaude/install.sh`, 'desktop-instructions', worktree, SHA],
        undefined,
        INSTALL_TIMEOUT_MS,
      ],
    ]);
  });

  test('installVibe creates the dotclaude vibe worktree before fetching', async () => {
    // given
    const order: string[] = [];
    const run = vi.fn<Runner>((cmd) => {
      order.push(cmd);
      return Promise.resolve({ code: 0, stdout: '', stderr: '' });
    });
    const prepare = vi.fn((plan: WorktreePlan) => {
      order.push(`prepare ${plan.path}`);
      return Promise.resolve(true);
    });
    const target = hostInstructions(run, () => '~/Documents/code/wts', home, prepare);
    // when
    await target.installVibe(SHA);
    // then
    expect(prepare).toHaveBeenCalledWith({
      repo: `${home}/Documents/code/dotclaude`,
      path: `${home}/Documents/code/wts/dotclaude-vibe`,
      branch: 'vibe',
    });
    expect(order).toEqual([`prepare ${home}/Documents/code/wts/dotclaude-vibe`, 'git', 'bash']);
  });

  test('installVibe throws and runs nothing when the worktree cannot be created', async () => {
    // given
    const run = runner();
    const prepare = () => Promise.reject(new Error('creating worktree: running git worktree add: fatal: x'));
    const target = hostInstructions(run, () => '~/Documents/code/wts', home, prepare);
    // when
    const got = target.installVibe(SHA);
    // then
    await expect(got).rejects.toThrow('creating worktree: running git worktree add: fatal: x');
    expect(run).not.toHaveBeenCalled();
  });

  test('installVibe throws and skips the install when the fetch fails', async () => {
    // given
    const run = runner(128, 'fatal: no such remote\n');
    const target = hostInstructions(run, () => '~/Documents/code/wts', home, ready);
    // when
    const got = target.installVibe(SHA);
    // then
    await expect(got).rejects.toThrow('fetching dotclaude vibe: fatal: no such remote');
    expect(run).toHaveBeenCalledOnce();
  });

  test('installVibe throws when install.sh fails', async () => {
    // given
    const run = vi
      .fn<Runner>()
      .mockResolvedValueOnce({ code: 0, stdout: '', stderr: '' })
      .mockResolvedValueOnce({ code: 1, stdout: '', stderr: 'installing instructions: reading commit\n' });
    const target = hostInstructions(run, () => '~/Documents/code/wts', home, ready);
    // when
    const got = target.installVibe(SHA);
    // then
    await expect(got).rejects.toThrow(
      'running install.sh desktop-instructions: installing instructions: reading commit',
    );
  });

  test('restoreMain runs install.sh desktop', async () => {
    // given
    const run = runner();
    const target = hostInstructions(run, () => '~/Documents/code/wts', home, ready);
    // when
    await target.restoreMain();
    // then
    expect(run).toHaveBeenCalledWith(
      'bash',
      [`${home}/Documents/code/dotclaude/install.sh`, 'desktop'],
      undefined,
      INSTALL_TIMEOUT_MS,
    );
  });

  test('restoreMain throws when install.sh fails', async () => {
    // given
    const run = runner(1, 'boom\n');
    const target = hostInstructions(run, () => '~/Documents/code/wts', home, ready);
    // when
    const got = target.restoreMain();
    // then
    await expect(got).rejects.toThrow('running install.sh desktop: boom');
  });

  test('readCommits reads both commit files', async () => {
    // given
    await mkdir(join(home, '.claude'));
    await writeFile(join(home, '.claude/instructions-commit'), `${SHA}\n`);
    await writeFile(join(home, '.claude/dotclaude-commit'), `${'c'.repeat(40)}\n`);
    const target = hostInstructions(runner(), () => '~/Documents/code/wts', home, ready);
    // when
    const got = await target.readCommits();
    // then
    expect(got).toEqual({ instructions: SHA, main: 'c'.repeat(40) });
  });

  test('takes install.sh and the vibe worktree from the configured worktrees folder', async () => {
    // given
    const run = runner();
    const target = hostInstructions(run, () => '/srv/code/wts', home, ready);
    // when
    await target.installVibe(SHA);
    await target.restoreMain();
    // then
    expect(run.mock.calls.map(([cmd, args]) => [cmd, ...args])).toEqual([
      ['git', '-C', '/srv/code/wts/dotclaude-vibe', 'fetch', 'origin', 'vibe'],
      ['bash', '/srv/code/dotclaude/install.sh', 'desktop-instructions', '/srv/code/wts/dotclaude-vibe', SHA],
      ['bash', '/srv/code/dotclaude/install.sh', 'desktop'],
    ]);
  });

  test.each([
    { name: 'an empty file', text: '\n' },
    { name: 'a file that is not a sha', text: 'main/../../x\n' },
  ])('readCommits gives null for $name', async ({ text }) => {
    // given
    await mkdir(join(home, '.claude'));
    await writeFile(join(home, '.claude/instructions-commit'), text);
    const target = hostInstructions(runner(), () => '~/Documents/code/wts', home, ready);
    // when
    const got = await target.readCommits();
    // then
    expect(got.instructions).toBeNull();
  });

  test('readCommits throws when a commit file cannot be read', async () => {
    // given
    await mkdir(join(home, '.claude/instructions-commit'), { recursive: true });
    const target = hostInstructions(runner(), () => '~/Documents/code/wts', home, ready);
    // when
    const got = target.readCommits();
    // then
    await expect(got).rejects.toThrow('EISDIR');
  });

  test('readCommits gives null for a missing file', async () => {
    // given
    await mkdir(join(home, '.claude'));
    await writeFile(join(home, '.claude/dotclaude-commit'), `${SHA}\n`);
    const target = hostInstructions(runner(), () => '~/Documents/code/wts', home, ready);
    // when
    const got = await target.readCommits();
    // then
    expect(got).toEqual({ instructions: null, main: SHA });
  });
});
