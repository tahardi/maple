import { describe, expect, test, vi } from 'vitest';
import type { WorktreePlan } from '@main/git/cardWorktree/worktreePlan';
import type { ProjectConfig } from '@shared/types/config/projectConfig';
import type { TabState } from '@shared/types/tabs/tabState';
import type { CardPr } from './cardPr';
import { startReview } from './startReview';

const project: ProjectConfig = {
  name: 'Dig Days',
  jiraKey: 'DIG',
  jiraBoardId: 1,
  plannerDir: '/tmp/dig',
  repo: 'o/dig-days',
  otherRepos: ['o/dig-tools'],
};

const cardTab: TabState = {
  id: 't1',
  projectKey: 'DIG',
  kind: 'card',
  cardKey: 'DIG-44',
  sessionId: 's1',
  worktreePath: null,
  worktreePaths: [],
};
const reviewTab: TabState = { ...cardTab, review: true };

function setup(open: readonly TabState[] = [], alive = true) {
  const order: string[] = [];
  let tabs = [...open];
  const sessions = {
    list: vi.fn(() => tabs),
    reviewCard: vi.fn(() => {
      order.push('review');
      return reviewTab;
    }),
    sendPrompt: vi.fn(() => {
      order.push('prompt');
    }),
    isAlive: vi.fn(() => alive),
    startFresh: vi.fn(() => {
      order.push('fresh');
      tabs = tabs.map((tab) => ({ ...tab, sessionId: 's-fresh' }));
      return Promise.resolve();
    }),
  };
  const findPr = vi.fn<(repos: readonly string[], cardKey: string) => Promise<CardPr>>(() =>
    Promise.resolve({ repo: 'o/dig-days', number: 7, branch: 'dig-44-tiles' }),
  );
  const prepare = vi.fn<(plan: WorktreePlan) => Promise<'created' | 'updated'>>(async () => {
    await Promise.resolve();
    order.push('prepared');
    return 'created';
  });
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const start = startReview({
    sessions,
    project: (key) => Promise.resolve(key === 'DIG' ? project : null),
    worktreesDir: () => '/code/wts',
    findPr,
    prepare,
    logger,
  });
  return { start, sessions, findPr, prepare, order, logger };
}

describe('startReview', () => {
  test('checks out the PR branch next to the repo and opens a review tab', async () => {
    // given
    const { start, sessions, findPr, prepare, order } = setup();
    // when
    const got = await start('DIG', 'DIG-44');
    // then
    expect(got).toBe(reviewTab);
    expect(findPr).toHaveBeenCalledWith(['o/dig-days', 'o/dig-tools'], 'DIG-44');
    expect(prepare).toHaveBeenCalledWith({
      repo: '/code/dig-days',
      path: '/code/wts/dig-days-dig-44-review',
      branch: 'dig-44-tiles',
    });
    expect(sessions.reviewCard).toHaveBeenCalledWith('DIG', 'DIG-44');
    expect(order).toEqual(['prepared', 'review']);
  });

  test('a second Review fast-forwards the worktree and sends the review prompt to the open review tab', async () => {
    // given
    const { start, sessions, order } = setup([reviewTab]);
    // when
    const got = await start('DIG', 'DIG-44');
    // then
    expect(got).toBe(reviewTab);
    expect(sessions.sendPrompt).toHaveBeenCalledWith('t1', '/card DIG-44 review');
    expect(sessions.reviewCard).not.toHaveBeenCalled();
    expect(order).toEqual(['prepared', 'prompt']);
  });

  test('a second Review starts the review fresh when its session has exited', async () => {
    // given
    const { start, sessions, order } = setup([reviewTab], false);
    // when
    const got = await start('DIG', 'DIG-44');
    // then
    expect(got).toEqual({ ...reviewTab, sessionId: 's-fresh' });
    expect(sessions.startFresh).toHaveBeenCalledWith('t1');
    expect(order).toEqual(['prepared', 'fresh']);
  });

  test('checks out the repo the PR is in when it is not the project repo', async () => {
    // given
    const { start, findPr, prepare } = setup();
    findPr.mockResolvedValue({ repo: 'o/dig-tools', number: 3, branch: 'dig-44-tools' });
    // when
    await start('DIG', 'DIG-44');
    // then
    expect(prepare).toHaveBeenCalledWith({
      repo: '/code/dig-tools',
      path: '/code/wts/dig-tools-dig-44-review',
      branch: 'dig-44-tools',
    });
  });

  test.each(['created', 'updated'] as const)('logs that the review checkout was %s', async (result) => {
    // given
    const { start, prepare, logger } = setup();
    prepare.mockResolvedValue(result);
    // when
    await start('DIG', 'DIG-44');
    // then
    expect(logger.info).toHaveBeenCalledWith('worktree', result, {
      cardKey: 'DIG-44',
      path: '/code/wts/dig-days-dig-44-review',
    });
  });

  test('returns an open plain card tab without touching GitHub or git', async () => {
    // given
    const { start, sessions, findPr, prepare } = setup([cardTab]);
    // when
    const got = await start('DIG', 'DIG-44');
    // then
    expect(got).toBe(cardTab);
    expect(findPr).not.toHaveBeenCalled();
    expect(prepare).not.toHaveBeenCalled();
    expect(sessions.sendPrompt).not.toHaveBeenCalled();
  });

  test('rejects an unknown project', async () => {
    // given
    const { start, findPr } = setup();
    // when
    const got = start('NOPE', 'NOPE-1');
    // then
    await expect(got).rejects.toThrow(/^opening review: unknown project NOPE$/);
    expect(findPr).not.toHaveBeenCalled();
  });

  test('opens no tab when the PR lookup fails', async () => {
    // given
    const { start, sessions, findPr, prepare } = setup();
    findPr.mockRejectedValue(new Error('finding PR: no open PR for DIG-44'));
    // when
    const got = start('DIG', 'DIG-44');
    // then
    await expect(got).rejects.toThrow(/^opening review: finding PR: no open PR for DIG-44$/);
    expect(prepare).not.toHaveBeenCalled();
    expect(sessions.reviewCard).not.toHaveBeenCalled();
  });

  test('opens no tab when the checkout fails', async () => {
    // given
    const { start, sessions, prepare } = setup();
    prepare.mockRejectedValue(new Error('creating review worktree: denied'));
    // when
    const got = start('DIG', 'DIG-44');
    // then
    await expect(got).rejects.toThrow(/^opening review: creating review worktree: denied$/);
    expect(sessions.reviewCard).not.toHaveBeenCalled();
  });
});
