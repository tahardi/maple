import { describe, expect, test, vi } from 'vitest';
import type { Card } from '@shared/types/jira/card';
import type { Runner } from '@main/remote/runner';
import { fakeRunner } from '@main/testing/fakeRunner';
import { NO_WORKTREE, prepareCardWorktree } from './prepareCardWorktree';

const card = (descriptionMd: string): Card => ({
  key: 'MPL-7',
  summary: 'Thing',
  status: 'To Do',
  points: 1,
  labels: [],
  blockedBy: [],
  epic: null,
  assignee: null,
  descriptionMd,
  url: 'https://example.atlassian.net/browse/MPL-7',
});

const workflow =
  '`git -C ~/code/maple worktree add ~/code/wts/maple-mpl-7-thing -b mpl-7-thing --no-track origin/main`';

const twoRepos = `${workflow.replaceAll('maple', 'dotclaude')}\n${workflow}`;

function setup(
  descriptionMd: string,
  codes: number[],
  over: Partial<{ getCard: () => Promise<Card>; worktreesDir: () => string }> = {},
) {
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const exec = vi.fn<Runner['exec']>();
  for (const code of codes) {
    exec.mockResolvedValueOnce({ stdout: '', stderr: code === 0 ? '' : 'boom', code });
  }
  const runner = fakeRunner({ exec });
  const prepare = prepareCardWorktree({
    getCard: () => Promise.resolve(card(descriptionMd)),
    runner,
    home: '/home/u',
    worktreesDir: () => '/home/u/code/wts',
    logger,
    ...over,
  });
  return { prepare, runner: { exec }, logger };
}

describe('prepareCardWorktree', () => {
  test('creates the worktree the card names and logs it', async () => {
    // given
    const { prepare, runner, logger } = setup(workflow, [1, 0, 1, 0]);
    // when
    await prepare('MPL-7');
    // then
    expect(runner.exec.mock.lastCall?.[0].slice(-7)).toEqual([
      'worktree',
      'add',
      '-b',
      'mpl-7-thing',
      '--no-track',
      '/home/u/code/wts/maple-mpl-7-thing',
      'origin/main',
    ]);
    expect(logger.info).toHaveBeenCalledWith('worktree', 'created', {
      cardKey: 'MPL-7',
      path: '/home/u/code/wts/maple-mpl-7-thing',
    });
  });

  test('leaves an existing worktree alone', async () => {
    // given
    const { prepare, runner, logger } = setup(workflow, [0]);
    // when
    await prepare('MPL-7');
    // then
    expect(runner.exec).toHaveBeenCalledOnce();
    expect(logger.info).not.toHaveBeenCalled();
  });

  test.each([
    {
      name: 'Jira fails',
      over: { getCard: () => Promise.reject(new Error('reading card MPL-7: down')) },
      error: 'reading card MPL-7: down',
    },
    {
      name: 'config is not loaded',
      over: {
        worktreesDir: () => {
          throw new Error('creating worktree: config is not loaded');
        },
      },
      error: 'creating worktree: config is not loaded',
    },
  ])('logs and resolves when $name', async ({ over, error }) => {
    // given
    const { prepare, runner, logger } = setup(workflow, [], over);
    // when
    const failures = await prepare('MPL-7');
    // then
    expect(failures).toEqual([]);
    expect(runner.exec).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith('worktree', 'failed', {
      operation: 'prepareCardWorktree',
      cardKey: 'MPL-7',
      error,
    });
  });

  test.each([
    { name: 'names no worktree', descriptionMd: 'No workflow.' },
    { name: 'names a worktree from origin/vibe', descriptionMd: workflow.replace('origin/main', 'origin/vibe') },
    { name: 'names a worktree outside the worktrees folder', descriptionMd: workflow.replace('wts/', 'tmp/') },
    {
      name: 'names a worktree without the card key',
      descriptionMd: workflow.replace('maple-mpl-7-thing', 'maple-thing'),
    },
  ])('refuses to start when the card $name', async ({ descriptionMd }) => {
    // given
    const { prepare, runner } = setup(descriptionMd, []);
    // when
    const got = prepare('MPL-7');
    // then
    await expect(got).rejects.toThrow(NO_WORKTREE);
    expect(runner.exec).not.toHaveBeenCalled();
  });

  test('logs a failure and returns it', async () => {
    // given
    const { prepare, logger } = setup(workflow, [1, 128]);
    // when
    const failures = await prepare('MPL-7');
    // then
    expect(failures).toEqual(['/home/u/code/wts/maple-mpl-7-thing: creating worktree: running git fetch origin: boom']);
    expect(logger.warn).toHaveBeenCalledWith('worktree', 'failed', {
      operation: 'prepareCardWorktree',
      cardKey: 'MPL-7',
      path: '/home/u/code/wts/maple-mpl-7-thing',
      error: 'creating worktree: running git fetch origin: boom',
    });
  });

  test('creates every worktree the card names', async () => {
    // given
    const { prepare, runner, logger } = setup(twoRepos, [1, 0, 1, 0, 1, 0, 1, 0]);
    // when
    const failures = await prepare('MPL-7');
    // then
    expect(failures).toEqual([]);
    const added = runner.exec.mock.calls.filter(([cmd]) => cmd.includes('add')).map(([cmd]) => cmd.at(-2));
    expect(added).toEqual(['/home/u/code/wts/dotclaude-mpl-7-thing', '/home/u/code/wts/maple-mpl-7-thing']);
    expect(logger.info.mock.calls).toEqual(added.map((path) => ['worktree', 'created', { cardKey: 'MPL-7', path }]));
  });

  test('keeps going after one fails and returns the failure', async () => {
    // given
    const { prepare, runner, logger } = setup(twoRepos, [1, 128, 1, 0, 1, 0]);
    const path = '/home/u/code/wts/dotclaude-mpl-7-thing';
    const error = 'creating worktree: running git fetch origin: boom';
    // when
    const failures = await prepare('MPL-7');
    // then
    expect(failures).toEqual([`${path}: ${error}`]);
    expect(runner.exec.mock.lastCall?.[0]).toContain('/home/u/code/wts/maple-mpl-7-thing');
    expect(logger.warn).toHaveBeenCalledWith('worktree', 'failed', {
      operation: 'prepareCardWorktree',
      cardKey: 'MPL-7',
      path,
      error,
    });
    expect(logger.info).toHaveBeenCalledWith('worktree', 'created', {
      cardKey: 'MPL-7',
      path: '/home/u/code/wts/maple-mpl-7-thing',
    });
  });

  test('creates a missing worktree after one that exists', async () => {
    // given
    const { prepare, runner, logger } = setup(twoRepos, [0, 1, 0, 1, 0]);
    const path = '/home/u/code/wts/maple-mpl-7-thing';
    // when
    const failures = await prepare('MPL-7');
    // then
    expect(failures).toEqual([]);
    expect(runner.exec.mock.calls.filter(([cmd]) => cmd.includes('add')).map(([cmd]) => cmd.at(-2))).toEqual([path]);
    expect(logger.info.mock.calls).toEqual([['worktree', 'created', { cardKey: 'MPL-7', path }]]);
  });

  test.each([
    {
      name: 'several lines',
      stderr: 'fatal: no origin\n\nfatal: no access\n',
      want: 'creating worktree: running git fetch origin: fatal: no origin fatal: no access',
    },
    {
      name: 'control characters',
      stderr: 'fatal:\u001b\u0007 no access',
      want: 'creating worktree: running git fetch origin: fatal: no access',
    },
    {
      name: 'a very long text',
      stderr: `${'x'.repeat(20_000)}${'y'.repeat(500)}`,
      want: `…${'y'.repeat(500)}`,
    },
  ])('returns an error with $name as one short line and logs it whole', async ({ stderr, want }) => {
    // given
    const { prepare, runner, logger } = setup(workflow, [1]);
    const path = '/home/u/code/wts/maple-mpl-7-thing';
    runner.exec.mockResolvedValueOnce({ stdout: '', stderr, code: 128 });
    // when
    const failures = await prepare('MPL-7');
    // then
    expect(failures).toEqual([`${path}: ${want}`]);
    expect(logger.warn).toHaveBeenCalledWith('worktree', 'failed', {
      operation: 'prepareCardWorktree',
      cardKey: 'MPL-7',
      path,
      error: `creating worktree: running git fetch origin: ${stderr.trim()}`,
    });
  });
});
