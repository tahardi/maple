import { describe, expect, test, vi } from 'vitest';
import type { Runner } from '@main/app/preflight';
import { vibeAhead } from './vibeAhead';
import { VIBE_GH_TIMEOUT_MS, MAPLE_REPO } from './vibeRepos';

function runner(result: { code: number; stdout?: string; stderr?: string }) {
  return vi.fn<Runner>(() => Promise.resolve({ stdout: '', stderr: '', ...result }));
}

describe('vibeAhead', () => {
  test('asks gh to compare the base with vibe', async () => {
    // given
    const run = runner({ code: 0, stdout: '3\n' });
    // when
    await vibeAhead(run, MAPLE_REPO, 'abc123');
    // then
    expect(run).toHaveBeenCalledWith(
      'gh',
      ['api', 'repos/tahardi/maple/compare/abc123...vibe', '--jq', '.ahead_by'],
      undefined,
      VIBE_GH_TIMEOUT_MS,
    );
  });

  test('compares the base with the head it is given', async () => {
    // given
    const run = runner({ code: 1, stderr: 'HTTP 404\n' });
    // when
    const got = vibeAhead(run, MAPLE_REPO, 'abc123', 'main');
    // then
    await expect(got).rejects.toThrow('comparing tahardi/maple main: HTTP 404');
    expect(run).toHaveBeenCalledWith(
      'gh',
      ['api', 'repos/tahardi/maple/compare/abc123...main', '--jq', '.ahead_by'],
      undefined,
      VIBE_GH_TIMEOUT_MS,
    );
  });

  test.each([
    { stdout: '3\n', ahead: 3 },
    { stdout: '0\n', ahead: 0 },
  ])('reads $stdout as $ahead', async ({ stdout, ahead }) => {
    // given
    const run = runner({ code: 0, stdout });
    // when
    const got = await vibeAhead(run, MAPLE_REPO, 'abc123');
    // then
    expect(got).toBe(ahead);
  });

  test('throws on a failed call', async () => {
    // given
    const run = runner({ code: 1, stderr: 'HTTP 404\n' });
    // when
    const got = vibeAhead(run, MAPLE_REPO, 'abc123');
    // then
    await expect(got).rejects.toThrow('comparing tahardi/maple vibe: HTTP 404');
  });

  test.each(['', '-1\n', '2.5\n', 'null\n'])('throws on output that is not a count: %j', async (stdout) => {
    // given
    const run = runner({ code: 0, stdout });
    // when
    const got = vibeAhead(run, MAPLE_REPO, 'abc123');
    // then
    await expect(got).rejects.toThrow('comparing tahardi/maple vibe: unreadable count');
  });
});
