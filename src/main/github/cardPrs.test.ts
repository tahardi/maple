import { describe, expect, test } from 'vitest';
import type { PrInfo } from '@shared/types/github/prInfo';
import { cardPrs } from './cardPrs';
import { batchKey, type BatchResult } from './prBatch';

function pr(repo: string, number: number, state: PrInfo['state'] = 'OPEN'): PrInfo {
  return {
    number,
    url: `https://github.com/${repo}/pull/${String(number)}`,
    title: `PR ${String(number)}`,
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

function batch(entries: [string, string, PrInfo[] | Error][]): BatchResult {
  return new Map(entries.map(([repo, branch, found]) => [batchKey({ repo, branch }), found]));
}

const urls = (found: PrInfo[] | Error) => (found instanceof Error ? found : found.map((p) => p.url));

describe('cardPrs', () => {
  test('lists one PR per repo across every repo and branch', () => {
    // given
    const found = batch([
      ['tahardi/maple', 'mpl-1-x', [pr('tahardi/maple', 5)]],
      ['tahardi/dotclaude', 'mpl-1-x', [pr('tahardi/dotclaude', 9)]],
    ]);
    // when
    const result = cardPrs(['tahardi/maple', 'tahardi/dotclaude'], ['mpl-1-x'], found);
    // then
    expect(urls(result)).toEqual([
      'https://github.com/tahardi/maple/pull/5',
      'https://github.com/tahardi/dotclaude/pull/9',
    ]);
  });

  test('prefers the open PR over a newer closed one in the same repo', () => {
    // given
    const found = batch([
      ['tahardi/maple', 'a', [pr('tahardi/maple', 8, 'CLOSED')]],
      ['tahardi/maple', 'b', [pr('tahardi/maple', 4, 'OPEN')]],
    ]);
    // when
    const result = cardPrs(['tahardi/maple'], ['a', 'b'], found);
    // then
    expect(urls(result)).toEqual(['https://github.com/tahardi/maple/pull/4']);
  });

  test('picks the newest PR when none is open', () => {
    // given
    const found = batch([
      ['tahardi/maple', 'a', [pr('tahardi/maple', 3, 'MERGED')]],
      ['tahardi/maple', 'b', [pr('tahardi/maple', 7, 'CLOSED'), pr('tahardi/maple', 2, 'CLOSED')]],
    ]);
    // when
    const result = cardPrs(['tahardi/maple'], ['a', 'b'], found);
    // then
    expect(urls(result)).toEqual(['https://github.com/tahardi/maple/pull/7']);
  });

  test('keeps the repos in the order given', () => {
    // given
    const found = batch([
      ['tahardi/a', 'x', [pr('tahardi/a', 1)]],
      ['tahardi/b', 'x', [pr('tahardi/b', 2)]],
    ]);
    // when
    const result = cardPrs(['tahardi/b', 'tahardi/a'], ['x'], found);
    // then
    expect(urls(result)).toEqual(['https://github.com/tahardi/b/pull/2', 'https://github.com/tahardi/a/pull/1']);
  });

  test('lists a PR found on two branches once', () => {
    // given
    const found = batch([
      ['tahardi/maple', 'a', [pr('tahardi/maple', 5)]],
      ['tahardi/maple', 'b', [pr('tahardi/maple', 5)]],
    ]);
    // when
    const result = cardPrs(['tahardi/maple'], ['a', 'b'], found);
    // then
    expect(urls(result)).toEqual(['https://github.com/tahardi/maple/pull/5']);
  });

  test('returns an empty list when no repo has a PR', () => {
    // given
    const found = batch([['tahardi/maple', 'a', []]]);
    // when
    const result = cardPrs(['tahardi/maple', 'tahardi/dotclaude'], ['a'], found);
    // then
    expect(result).toEqual([]);
  });

  test('returns the error when any repo lookup failed', () => {
    // given
    const failure = new Error('listing PRs in tahardi/dotclaude: Could not resolve');
    const found = batch([
      ['tahardi/maple', 'a', [pr('tahardi/maple', 5)]],
      ['tahardi/dotclaude', 'a', failure],
    ]);
    // when
    const result = cardPrs(['tahardi/maple', 'tahardi/dotclaude'], ['a'], found);
    // then
    expect(result).toBe(failure);
  });
});
