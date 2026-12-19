import { describe, expect, test, vi } from 'vitest';
import type { Runner } from '@main/app/preflight';
import { betaBehindMain } from './betaBehindMain';

type Answer = { code: number; stdout: string; stderr: string };

const ok = (stdout: string): Answer => ({ code: 0, stdout: `${stdout}\n`, stderr: '' });

function fakeRunner(answers: Record<string, Answer>): Runner {
  return vi.fn((_cmd: string, args: string[]) => {
    const repo = args[1]?.split('/')[2] ?? '';
    return Promise.resolve(answers[repo] ?? ok('0'));
  });
}

describe('betaBehindMain', () => {
  test.each([
    { maple: ok('0'), dotclaude: ok('0'), expected: [] },
    {
      maple: ok('3'),
      dotclaude: ok('0'),
      expected: ['beta is 3 commits behind main in maple: ask a Beta session to merge main into beta'],
    },
    {
      maple: ok('0'),
      dotclaude: ok('1'),
      expected: ['beta is 1 commit behind main in dotclaude: ask a Beta session to merge main into beta'],
    },
    {
      maple: { code: 1, stdout: '', stderr: 'HTTP 404: Not Found\n' },
      dotclaude: ok('0'),
      expected: ['checking beta against main in maple: HTTP 404: Not Found'],
    },
    {
      maple: ok('0'),
      dotclaude: ok('abc'),
      expected: ['checking beta against main in dotclaude: reading "abc"'],
    },
  ])(
    'returns $expected when maple prints $maple.stdout and dotclaude prints $dotclaude.stdout',
    async ({ maple, dotclaude, expected }) => {
      // given
      const run = fakeRunner({ maple, dotclaude });
      // when
      const warnings = await betaBehindMain(run);
      // then
      expect(warnings).toEqual(expected);
    },
  );

  test('asks gh to compare beta with main in each repo', async () => {
    // given
    const run = fakeRunner({});
    // when
    await betaBehindMain(run);
    // then
    expect(vi.mocked(run).mock.calls).toEqual([
      ['gh', ['api', 'repos/tahardi/maple/compare/beta...main', '--jq', '.ahead_by'], undefined, 10_000],
      ['gh', ['api', 'repos/tahardi/dotclaude/compare/beta...main', '--jq', '.ahead_by'], undefined, 10_000],
    ]);
  });
});
