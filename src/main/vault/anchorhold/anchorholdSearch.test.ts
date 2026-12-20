import { describe, expect, test, vi } from 'vitest';
import type { Runner } from '@main/app/preflight';
import { anchorholdSearch } from './anchorholdSearch';

function runner(stdout: string, code = 0, stderr = ''): Runner {
  return vi.fn<Runner>(() => Promise.resolve({ code, stdout, stderr }));
}

const hit = {
  vault: 'personal',
  path: 'Projects/Spike.md',
  title: 'Spike',
  heading: 'Findings',
  score: 0.5,
  similarity: null,
  snippet: 'the spike found',
  token_estimate: 40,
  tags: [],
  matched_by: ['keyword'],
};

describe('anchorholdSearch', () => {
  test('runs anchorhold search with the query after --', async () => {
    // given
    const run = runner('[]');
    // when
    await anchorholdSearch('-n spike', run);
    // then
    expect(run).toHaveBeenCalledWith(
      'anchorhold',
      ['search', '--json', '-n', '25', '--', '-n spike'],
      undefined,
      30_000,
    );
  });

  test('returns each hit with its vault in front of its path', async () => {
    // given
    const run = runner(JSON.stringify([hit]));
    // when
    const hits = await anchorholdSearch('spike', run);
    // then
    expect(hits).toEqual([
      { path: 'personal/Projects/Spike.md', title: 'Spike', heading: 'Findings', snippet: 'the spike found' },
    ]);
  });

  test.each([
    { name: 'a failed run with its last error line', stdout: '', code: 1, stderr: 'x\nno index\n', want: 'no index' },
    { name: 'a failed run with no error text', stdout: '', code: 2, stderr: '', want: 'exited with code 2' },
    { name: 'unreadable output', stdout: 'oops', code: 0, stderr: '', want: 'unreadable output' },
  ])('throws on $name', async ({ stdout, code, stderr, want }) => {
    // given
    const run = runner(stdout, code, stderr);
    // when
    const searched = anchorholdSearch('spike', run);
    // then
    await expect(searched).rejects.toThrow(want);
  });
});
