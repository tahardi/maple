import { describe, expect, test, vi } from 'vitest';
import type { Runner } from '@main/app/preflight';
import { vibeTip } from './vibeTip';
import { VIBE_GH_TIMEOUT_MS, DOTCLAUDE_REPO, MAPLE_REPO } from './vibeRepos';

const SHA = 'a'.repeat(40);

function runner(result: { code: number; stdout?: string; stderr?: string }) {
  return vi.fn<Runner>(() => Promise.resolve({ stdout: '', stderr: '', ...result }));
}

describe('vibeTip', () => {
  test('reads the vibe tip sha with gh', async () => {
    // given
    const run = runner({ code: 0, stdout: `${SHA}\n` });
    // when
    const got = await vibeTip(run, DOTCLAUDE_REPO);
    // then
    expect(got).toBe(SHA);
    expect(run).toHaveBeenCalledWith(
      'gh',
      ['api', 'repos/tahardi/dotclaude/commits/vibe', '--jq', '.sha'],
      undefined,
      VIBE_GH_TIMEOUT_MS,
    );
  });

  test('reads another branch tip when asked', async () => {
    // given
    const run = runner({ code: 0, stdout: `${SHA}\n` });
    // when
    const got = await vibeTip(run, MAPLE_REPO, 'main');
    // then
    expect(got).toBe(SHA);
    expect(run).toHaveBeenCalledWith(
      'gh',
      ['api', 'repos/tahardi/maple/commits/main', '--jq', '.sha'],
      undefined,
      VIBE_GH_TIMEOUT_MS,
    );
  });

  test('throws on a failed call', async () => {
    // given
    const run = runner({ code: 1, stderr: 'HTTP 502\n' });
    // when
    const got = vibeTip(run, DOTCLAUDE_REPO);
    // then
    await expect(got).rejects.toThrow('reading tahardi/dotclaude vibe tip: HTTP 502');
  });

  test('throws on empty output', async () => {
    // given
    const run = runner({ code: 0, stdout: '\n' });
    // when
    const got = vibeTip(run, DOTCLAUDE_REPO);
    // then
    await expect(got).rejects.toThrow('reading tahardi/dotclaude vibe tip: empty answer');
  });

  test.each(['abc123\n', `${'A'.repeat(40)}\n`, '--upload-pack=x\n', `${SHA} extra\n`])(
    'throws on output that is not a sha: %j',
    async (stdout) => {
      // given
      const run = runner({ code: 0, stdout });
      // when
      const got = vibeTip(run, DOTCLAUDE_REPO);
      // then
      await expect(got).rejects.toThrow('reading tahardi/dotclaude vibe tip: unreadable sha');
    },
  );
});
