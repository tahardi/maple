import { describe, expect, test, vi } from 'vitest';
import type { Fetched } from '@shared/types/app/fetched';
import type { PrInfo } from '@shared/types/github/prInfo';
import { worktreePrs } from './worktreePrs';

function pr(number: number, state: PrInfo['state'] = 'OPEN', repo = 'maple'): PrInfo {
  return {
    number,
    url: `https://github.com/tahardi/${repo}/pull/${String(number)}`,
    title: 'title',
    state,
    deviations: null,
    needsTaylor: null,
    cardImpacts: null,
    body: '',
    headSha: 'a'.repeat(40),
    mergeable: 'MERGEABLE',
    checks: { passed: 0, failed: 0, pending: 0, total: 0, runs: [] },
  };
}

const polled = (data: PrInfo | null, error: string | null = null): Fetched<PrInfo> => ({
  data,
  error,
  fetchedAt: data === null ? null : '2026-12-08T00:00:00.000Z',
});

function latestFrom(byWorktree: Record<string, Fetched<PrInfo>>) {
  return vi.fn((_tabId: string, worktree: string) => Promise.resolve(byWorktree[worktree] ?? polled(null)));
}

describe('worktreePrs', () => {
  test('lists the open PR of every worktree in worktree order', async () => {
    // given
    const latest = latestFrom({ '/a': polled(pr(1)), '/b': polled(pr(2, 'OPEN', 'dotclaude')) });
    // when
    const result = await worktreePrs(latest, 't1', ['/b', '/a']);
    // then
    expect(result.map((p) => p.number)).toEqual([2, 1]);
    expect(latest).toHaveBeenCalledWith('t1', '/a');
    expect(latest).toHaveBeenCalledWith('t1', '/b');
  });

  test('skips worktrees whose PR is merged, closed, or missing', async () => {
    // given
    const latest = latestFrom({
      '/a': polled(pr(1, 'MERGED')),
      '/b': polled(pr(2, 'CLOSED')),
      '/c': polled(null),
      '/d': polled(pr(4)),
    });
    // when
    const result = await worktreePrs(latest, 't1', ['/a', '/b', '/c', '/d']);
    // then
    expect(result.map((p) => p.number)).toEqual([4]);
  });

  test('lists a PR two worktrees share once', async () => {
    // given
    const latest = latestFrom({ '/a': polled(pr(1)), '/b': polled(pr(1)) });
    // when
    const result = await worktreePrs(latest, 't1', ['/a', '/b']);
    // then
    expect(result).toEqual([pr(1)]);
  });

  test("keeps a worktree's last PR when its poll failed with data", async () => {
    // given
    const latest = latestFrom({ '/a': polled(pr(1), 'listing PRs: offline') });
    // when
    const result = await worktreePrs(latest, 't1', ['/a']);
    // then
    expect(result).toEqual([pr(1)]);
  });

  test('rejects with the poll error when a worktree has no data and an error', async () => {
    // given
    const latest = latestFrom({ '/a': polled(pr(1)), '/b': polled(null, 'offline') });
    // when
    const result = worktreePrs(latest, 't1', ['/a', '/b']);
    // then
    await expect(result).rejects.toThrow(/^listing open PRs: offline$/);
  });
});
