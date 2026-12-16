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

function setup(open: readonly TabState[] = []) {
  const order: string[] = [];
  const sessions = {
    list: vi.fn(() => [...open]),
    reviewCard: vi.fn(() => {
      order.push('review');
      return reviewTab;
    }),
    sendPrompt: vi.fn(() => {
      order.push('prompt');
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
  const start = startReview({
    sessions,
    project: (key) => Promise.resolve(key === 'DIG' ? project : null),
    worktreesDir: () => '/code/wts',
    findPr,
    prepare,
  });
  return { start, sessions, findPr, prepare, order };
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
