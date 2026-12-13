import { describe, expect, test, vi } from 'vitest';
import type { Card } from '@shared/types/jira/card';
import type { Runner } from '@main/remote/runner';
import { fakeRunner } from '@main/testing/fakeRunner';
import { prepareCardWorktree } from './prepareCardWorktree';

const card = (descriptionMd: string): Card => ({
  key: 'MPL-7',
  summary: 'Thing',
  status: 'To Do',
  points: 1,
  labels: [],
  blockedBy: [],
  epic: null,
  descriptionMd,
  url: 'https://example.atlassian.net/browse/MPL-7',
});

const workflow =
  '`git -C ~/code/maple worktree add ~/code/wts/maple-mpl-7-thing -b mpl-7-thing --no-track origin/main`';

function setup(descriptionMd: string, codes: number[]) {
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
    expect(runner.exec).toHaveBeenLastCalledWith(expect.arrayContaining(['worktree', 'add', '-b', 'mpl-7-thing']));
    expect(logger.info).toHaveBeenCalledWith('worktree', 'created', {
      cardKey: 'MPL-7',
      path: '/home/u/code/wts/maple-mpl-7-thing',
    });
  });

  test('does nothing when the card names no worktree', async () => {
    // given
    const { prepare, runner } = setup('No workflow.', []);
    // when
    await prepare('MPL-7');
    // then
    expect(runner.exec).not.toHaveBeenCalled();
  });

  test('logs a failure and resolves', async () => {
    // given
    const { prepare, logger } = setup(workflow, [1, 128]);
    // when
    await prepare('MPL-7');
    // then
    expect(logger.warn).toHaveBeenCalledWith('worktree', 'failed', {
      operation: 'prepareCardWorktree',
      cardKey: 'MPL-7',
      error: 'creating worktree fetch origin: boom',
    });
  });
});
