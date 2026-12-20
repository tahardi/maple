import { describe, expect, test, vi } from 'vitest';
import type { ExecInput } from '@main/util/execInput';
import { readXenaSettings, saveXenaSettings } from './xenaSettings';

const shown = {
  version: 1,
  files: {
    audit: {
      path: '/c/audit.yaml',
      exists: true,
      settings: { version: 1, vault: '/v', check_timeout: 120_000_000_000 },
    },
    backup: { path: '/c/backup.yaml', exists: false, error: 'loading backup config: no such file' },
  },
};

function ok(stdout: string) {
  return vi.fn<ExecInput>(() => Promise.resolve({ code: 0, stdout, stderr: '' }));
}

describe('readXenaSettings', () => {
  test('returns each file with the audit timeout in seconds', async () => {
    // given
    const exec = ok(JSON.stringify(shown));
    // when
    const read = await readXenaSettings(exec);
    // then
    expect(read).toEqual({
      error: null,
      files: {
        audit: { exists: true, settings: { version: 1, vault: '/v', check_timeout_seconds: 120 }, error: null },
        backup: { exists: false, settings: null, error: 'loading backup config: no such file' },
      },
    });
    expect(exec).toHaveBeenCalledWith(['config', 'show', '--json'], null, 20_000);
  });

  test.each([
    {
      name: 'a missing xena',
      result: { code: 127, stdout: '', stderr: '' },
      want: "reading Xena settings: xena is not installed or not on Maple's PATH",
    },
    {
      name: 'unreadable output',
      result: { code: 0, stdout: 'nope', stderr: '' },
      want: 'reading Xena settings: xena printed unreadable output',
    },
  ])('reports $name', async ({ result, want }) => {
    // given
    const exec = vi.fn<ExecInput>(() => Promise.resolve(result));
    // when
    const read = await readXenaSettings(exec);
    // then
    expect(read).toEqual({ files: {}, error: want });
  });
});

describe('saveXenaSettings', () => {
  test('sends the timeout back in nanoseconds', async () => {
    // given
    const exec = ok('{"version":1}');
    // when
    const error = await saveXenaSettings('audit', { version: 1, vault: '/v', check_timeout_seconds: 90 }, exec);
    // then
    expect(error).toBeNull();
    expect(exec).toHaveBeenCalledWith(
      ['config', 'set', 'audit'],
      JSON.stringify({ version: 1, vault: '/v', check_timeout: 90_000_000_000 }),
      120_000,
    );
  });

  test('adds the version to a new file', async () => {
    // given
    const exec = ok('{"version":1}');
    // when
    await saveXenaSettings('backup', { mount: '/media/b' }, exec);
    // then
    expect(exec).toHaveBeenCalledWith(['config', 'set', 'backup'], '{"version":1,"mount":"/media/b"}', 120_000);
  });

  test('returns the last error line', async () => {
    // given
    const exec = vi.fn<ExecInput>(() =>
      Promise.resolve({ code: 1, stdout: '', stderr: 'checking backup settings: mount is not absolute\n' }),
    );
    // when
    const error = await saveXenaSettings('backup', { mount: 'b' }, exec);
    // then
    expect(error).toBe('saving Xena backup settings: checking backup settings: mount is not absolute');
  });
});
