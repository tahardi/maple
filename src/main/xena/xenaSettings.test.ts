import { homedir } from 'node:os';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { appLogger } from '@main/app/log/log';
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

const allow = () => Promise.resolve(true);

function ok(stdout: string) {
  return vi.fn<ExecInput>(() => Promise.resolve({ code: 0, stdout, stderr: '' }));
}

beforeEach(() => {
  vi.spyOn(appLogger, 'info').mockImplementation(() => undefined);
  vi.spyOn(appLogger, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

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
    expect(appLogger.warn).toHaveBeenCalledWith('xena', 'failed', { operation: 'readXenaSettings', error: want });
  });
});

describe('saveXenaSettings', () => {
  test('sends the timeout back in nanoseconds', async () => {
    // given
    const exec = ok('{"version":1}');
    // when
    const error = await saveXenaSettings('audit', { version: 1, vault: '/v', check_timeout_seconds: 90 }, allow, exec);
    // then
    expect(error).toBeNull();
    expect(exec).toHaveBeenCalledWith(
      ['config', 'set', 'audit'],
      JSON.stringify({ version: 1, vault: '/v', check_timeout: 90_000_000_000 }),
      120_000,
    );
    expect(appLogger.info).toHaveBeenCalledWith('xena', 'settings saved', { file: 'audit' });
  });

  test.each([
    { file: 'audit', key: 'vault' },
    { file: 'backup', key: 'mount' },
  ] as const)('sends the $file $key folder without a ~', async ({ file, key }) => {
    // given
    const exec = ok('{"version":1}');
    // when
    await saveXenaSettings(file, { version: 1, [key]: '~/notes' }, allow, exec);
    // then
    const sent = JSON.stringify({ version: 1, [key]: `${homedir()}/notes` });
    expect(exec).toHaveBeenCalledWith(['config', 'set', file], sent, 120_000);
  });

  test('adds the version to a new file', async () => {
    // given
    const exec = ok('{"version":1}');
    // when
    await saveXenaSettings('backup', { mount: '/media/b' }, allow, exec);
    // then
    expect(exec).toHaveBeenCalledWith(['config', 'set', 'backup'], '{"version":1,"mount":"/media/b"}', 120_000);
  });

  test('returns why Xena refused the settings', async () => {
    // given
    const exec = vi.fn<ExecInput>(() =>
      Promise.resolve({
        code: 1,
        stdout: '',
        stderr: JSON.stringify({
          level: 'ERROR',
          msg: 'running xena',
          error: 'checking backup settings: mount is not absolute',
        }),
      }),
    );
    // when
    const error = await saveXenaSettings('backup', { mount: 'b' }, allow, exec);
    // then
    expect(error).toBe('saving Xena backup settings: checking backup settings: mount is not absolute');
    expect(appLogger.warn).toHaveBeenCalledWith('xena', 'failed', { operation: 'saveXenaSettings', error });
  });

  const mine = { version: 1, settings: { jira_script: '/mine.py', warn_days: 14 }, entries: [] };
  const inventory = { exists: true, settings: mine };
  const missing = { exists: false, error: 'loading inventory: no such file' };

  test.each([
    { name: 'the script stays the same', current: inventory, settings: { jira_script: '/mine.py', warn_days: 7 } },
    { name: 'a new file names no script', current: missing, settings: { warn_days: 7 } },
  ])('saves key reminders without asking when $name', async ({ current, settings }) => {
    // given
    const exec = ok(JSON.stringify({ version: 1, files: { inventory: current } }));
    const authorize = vi.fn(allow);
    const next = { version: 1, settings, entries: [] };
    // when
    const error = await saveXenaSettings('inventory', next, authorize, exec);
    // then
    expect(error).toBeNull();
    expect(authorize).not.toHaveBeenCalled();
    expect(exec).toHaveBeenLastCalledWith(['config', 'set', 'inventory'], JSON.stringify(next), 120_000);
  });

  test.each([
    { name: 'the script changes', current: inventory, next: { settings: { jira_script: '/other.py' } } },
    { name: 'the script is removed', current: inventory, next: { settings: { warn_days: 14 } } },
    { name: 'a new file names a script', current: missing, next: { settings: { jira_script: '/other.py' } } },
    {
      name: 'the script hides behind a key Xena reads the same way',
      current: inventory,
      next: { ...mine, ['Setting\u017f']: { ['JIRA_\u017fCRIPT']: '/other.py' } },
    },
  ])('asks before saving when $name', async ({ current, next }) => {
    // given
    const exec = ok(JSON.stringify({ version: 1, files: { inventory: current } }));
    const authorize = vi.fn(allow);
    // when
    const error = await saveXenaSettings('inventory', next, authorize, exec);
    // then
    expect(error).toBeNull();
    expect(authorize).toHaveBeenCalledExactlyOnceWith(['Xena reminder script']);
    expect(exec).toHaveBeenLastCalledWith(['config', 'set', 'inventory'], expect.any(String), 120_000);
  });

  test('does not save a script change that was not authorized', async () => {
    // given
    const exec = ok(JSON.stringify({ version: 1, files: { inventory } }));
    // when
    const error = await saveXenaSettings(
      'inventory',
      { settings: { jira_script: '/other.py' } },
      () => Promise.resolve(false),
      exec,
    );
    // then
    expect(error).toBe('authorizing settings change: not authorized');
    expect(exec).toHaveBeenCalledExactlyOnceWith(['config', 'show', '--json'], null, 20_000);
  });

  test('returns why the script change could not be authorized', async () => {
    // given
    const exec = ok(JSON.stringify({ version: 1, files: { inventory } }));
    const why = 'authorizing settings change: Xena is not installed, so Maple cannot check your YubiKey';
    const next = { settings: { jira_script: '/other.py' } };
    // when
    const error = await saveXenaSettings('inventory', next, () => Promise.reject(new Error(why)), exec);
    // then
    expect(error).toBe(why);
    expect(exec).toHaveBeenCalledOnce();
  });

  test('does not save key reminders when the current ones cannot be read', async () => {
    // given
    const exec = ok('nope');
    // when
    const error = await saveXenaSettings('inventory', mine, allow, exec);
    // then
    expect(error).toBe('reading Xena settings: xena printed unreadable output');
    expect(exec).toHaveBeenCalledOnce();
  });
});
