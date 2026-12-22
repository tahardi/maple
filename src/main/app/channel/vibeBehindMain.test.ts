import { describe, expect, test, vi } from 'vitest';
import type { Runner } from '@main/app/preflight';
import { vibeBehindMain } from './vibeBehindMain';

type Answer = { code: number; stdout: string; stderr: string };

const ok = (stdout: string): Answer => ({ code: 0, stdout: `${stdout}\n`, stderr: '' });

function fakeRunner(answers: Record<string, Answer>): Runner {
  return vi.fn((_cmd: string, args: string[]) => {
    const repo = args[1]?.split('/')[2] ?? '';
    return Promise.resolve(answers[repo] ?? ok('0'));
  });
}

describe('vibeBehindMain', () => {
  const notFound: Answer = { code: 1, stdout: '', stderr: 'HTTP 404: Not Found\n' };

  test.each([
    { mapleLabel: '0', dotclaudeLabel: '0', maple: ok('0'), dotclaude: ok('0'), behind: [0, 0], errors: [] },
    { mapleLabel: '3', dotclaudeLabel: '0', maple: ok('3'), dotclaude: ok('0'), behind: [3, 0], errors: [] },
    { mapleLabel: '0', dotclaudeLabel: '1', maple: ok('0'), dotclaude: ok('1'), behind: [0, 1], errors: [] },
    {
      mapleLabel: 'code 1 HTTP 404',
      dotclaudeLabel: '0',
      maple: notFound,
      dotclaude: ok('0'),
      behind: [0, 0],
      errors: ['checking vibe against main in maple: HTTP 404: Not Found'],
    },
    {
      mapleLabel: '0',
      dotclaudeLabel: 'abc',
      maple: ok('0'),
      dotclaude: ok('abc'),
      behind: [0, 0],
      errors: ['checking vibe against main in dotclaude: reading "abc"'],
    },
    {
      mapleLabel: 'code 127 and no stderr',
      dotclaudeLabel: '0',
      maple: { code: 127, stdout: '', stderr: '' },
      dotclaude: ok('0'),
      behind: [0, 0],
      errors: ['checking vibe against main in maple: exiting with code 127'],
    },
    {
      mapleLabel: 'a timeout',
      dotclaudeLabel: '0',
      maple: { code: 1, stdout: '', stderr: 'timing out after 10000ms' },
      dotclaude: ok('0'),
      behind: [0, 0],
      errors: ['checking vibe against main in maple: timing out after 10000ms'],
    },
    {
      mapleLabel: '2',
      dotclaudeLabel: 'code 1 HTTP 404',
      maple: ok('2'),
      dotclaude: notFound,
      behind: [2, 0],
      errors: ['checking vibe against main in dotclaude: HTTP 404: Not Found'],
    },
    {
      mapleLabel: 'code 1 HTTP 404',
      dotclaudeLabel: 'code 1 HTTP 404',
      maple: notFound,
      dotclaude: notFound,
      behind: [0, 0],
      errors: ['checking vibe against main in maple and dotclaude: HTTP 404: Not Found'],
    },
    {
      mapleLabel: 'code 1 HTTP 404',
      dotclaudeLabel: 'abc',
      maple: notFound,
      dotclaude: ok('abc'),
      behind: [0, 0],
      errors: [
        'checking vibe against main in maple: HTTP 404: Not Found',
        'checking vibe against main in dotclaude: reading "abc"',
      ],
    },
  ])(
    'counts $behind behind with $errors when maple prints $mapleLabel and dotclaude prints $dotclaudeLabel',
    async ({ maple, dotclaude, behind, errors }) => {
      // given
      const run = fakeRunner({ maple, dotclaude });
      // when
      const result = await vibeBehindMain(run);
      // then
      expect(result).toEqual({ behind: { maple: behind[0], dotclaude: behind[1] }, errors });
    },
  );

  test('asks gh to compare vibe with main in each repo', async () => {
    // given
    const run = fakeRunner({});
    // when
    await vibeBehindMain(run);
    // then
    expect(vi.mocked(run).mock.calls).toEqual([
      ['gh', ['api', 'repos/tahardi/maple/compare/vibe...main', '--jq', '.ahead_by'], undefined, 10_000],
      ['gh', ['api', 'repos/tahardi/dotclaude/compare/vibe...main', '--jq', '.ahead_by'], undefined, 10_000],
    ]);
  });
});
