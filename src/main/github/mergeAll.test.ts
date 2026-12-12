import { describe, expect, test, vi } from 'vitest';
import type { PrInfo } from '@shared/types/github/prInfo';
import { mergeAll } from './mergeAll';

function pr(repo: string, number: number): PrInfo {
  return {
    number,
    url: `https://github.com/tahardi/${repo}/pull/${String(number)}`,
    title: 'title',
    state: 'OPEN',
    deviations: null,
    needsTaylor: null,
    cardImpacts: null,
    body: '',
    headSha: 'a'.repeat(40),
    mergeable: 'MERGEABLE',
    checks: { passed: 0, failed: 0, pending: 0, total: 0, runs: [] },
  };
}

const maple = pr('maple', 1);
const dotclaude = pr('dotclaude', 2);
const littleThings = pr('little-things', 3);

describe('mergeAll', () => {
  test('merges the project repo last', async () => {
    // given
    const merge = vi.fn(() => Promise.resolve());
    // when
    await mergeAll([maple, dotclaude], 'tahardi/maple', merge);
    // then
    expect(merge.mock.calls).toEqual([[dotclaude], [maple]]);
  });

  test('merges a single PR', async () => {
    // given
    const merge = vi.fn(() => Promise.resolve());
    // when
    await mergeAll([maple], 'tahardi/maple', merge);
    // then
    expect(merge.mock.calls).toEqual([[maple]]);
  });

  test('stops at the first failure and names what merged, what failed, and what was not tried', async () => {
    // given
    const merge = vi.fn((p: PrInfo) =>
      p === littleThings ? Promise.reject(new Error('approving PR: merging: boom')) : Promise.resolve(),
    );
    // when
    const result = mergeAll([maple, dotclaude, littleThings], 'tahardi/maple', merge);
    // then
    await expect(result).rejects.toThrow(
      'approving PRs: merged dotclaude PR #2; little-things PR #3 failed: approving PR: merging: boom; ' +
        'not tried: maple PR #1',
    );
    expect(merge.mock.calls).toEqual([[dotclaude], [littleThings]]);
  });

  test('says none merged when the first fails', async () => {
    // given
    const merge = vi.fn(() => Promise.reject(new Error('approving PR: PR targets dev, not main')));
    // when
    const result = mergeAll([maple, dotclaude], 'tahardi/maple', merge);
    // then
    await expect(result).rejects.toThrow(
      'approving PRs: merged none; dotclaude PR #2 failed: approving PR: PR targets dev, not main; ' +
        'not tried: maple PR #1',
    );
  });
});
