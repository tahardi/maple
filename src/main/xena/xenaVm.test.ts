import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { appLogger } from '@main/app/log/log';
import type { ExecInput } from '@main/util/execInput';
import { checkXenaVm, runXenaVm, xenaRelease } from './xenaVm';

function exec(code: number, stdout: string, stderr = '') {
  return vi.fn<ExecInput>(() => Promise.resolve({ code, stdout, stderr }));
}

const stale = {
  version: 1,
  up_to_date: false,
  needs_rebuild: false,
  recorded: true,
  dotclaude_checked: true,
  summary: 'update in place with make vm-update: dotclaude',
  changes: [{ part: 'dotclaude', in_place: true }],
};

beforeEach(() => {
  vi.spyOn(appLogger, 'info').mockImplementation(() => undefined);
  vi.spyOn(appLogger, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('checkXenaVm', () => {
  test('reads an out-of-date VM from a failing check', async () => {
    // given
    const run = exec(1, JSON.stringify(stale), 'vm recipe: stale');
    // when
    const got = await checkXenaVm(run);
    // then
    expect(got).toEqual({
      error: null,
      check: {
        upToDate: false,
        needsRebuild: false,
        summary: 'update in place with make vm-update: dotclaude',
        changes: [{ part: 'dotclaude', inPlace: true }],
      },
    });
    expect(run).toHaveBeenCalledWith(['vm', 'check', '--json'], null, 60_000);
  });

  test('reports a check that printed nothing', async () => {
    // given
    const run = exec(1, '', 'loading vm config: missing\n');
    // when
    const got = await checkXenaVm(run);
    // then
    const error = 'checking the Xena VM: loading vm config: missing';
    expect(got).toEqual({ check: null, error });
    expect(appLogger.warn).toHaveBeenCalledWith('xena', 'failed', { operation: 'checkXenaVm', error });
  });
});

describe('runXenaVm', () => {
  test('returns the update lines', async () => {
    // given
    const run = exec(0, JSON.stringify({ version: 1, outcome: 'done', output: ['dotclaude: updated'] }));
    // when
    const got = await runXenaVm('update', run);
    // then
    expect(got).toEqual({ error: null, output: ['dotclaude: updated'] });
    expect(run).toHaveBeenCalledWith(['vm', 'update', '--yes', '--json'], null, 1_800_000);
  });

  test('returns the update error', async () => {
    // given
    const body = { version: 1, outcome: 'not_running', output: [], error: 'vm is not running' };
    const run = exec(1, JSON.stringify(body));
    // when
    const got = await runXenaVm('update', run);
    // then
    expect(got).toEqual({ error: 'updating the Xena VM: vm is not running', output: [] });
  });

  test('reports an update that failed without saying why', async () => {
    // given
    const run = exec(1, JSON.stringify({ version: 1, outcome: 'failed', output: ['copying'] }), 'copying: denied\n');
    // when
    const got = await runXenaVm('update', run);
    // then
    expect(got).toEqual({ error: 'updating the Xena VM: copying: denied', output: ['copying'] });
  });

  test.each([
    { action: 'start', code: 0, stderr: '', want: { error: null, output: ['vm started'] }, level: 'info' },
    {
      action: 'stop',
      code: 1,
      stderr: 'stopping vm: busy\n',
      want: { error: 'running xena vm stop: stopping vm: busy', output: ['vm started'] },
      level: 'warn',
    },
  ] as const)('runs $action and returns its result', async ({ action, code, stderr, want, level }) => {
    // given
    const run = exec(code, 'vm started\n', stderr);
    // when
    const got = await runXenaVm(action, run);
    // then
    expect(got).toEqual(want);
    expect(run).toHaveBeenCalledWith(['vm', action, '--yes'], null, 900_000);
    expect(appLogger[level]).toHaveBeenCalledOnce();
  });

  const cancelled = 'connecting to libvirt: authentication cancelled: user cancelled authentication process';

  test.each([
    {
      action: 'stop',
      stdout: '',
      stderr: JSON.stringify({ level: 'ERROR', msg: 'running xena', error: `stopping vm: ${cancelled}` }),
    },
    {
      action: 'update',
      stdout: JSON.stringify({ version: 1, outcome: 'failed', output: [], error: `updating vm: ${cancelled}` }),
      stderr: '',
    },
  ] as const)(
    'returns nothing when the password prompt for $action is cancelled',
    async ({ action, stdout, stderr }) => {
      // given
      const run = exec(1, stdout, stderr);
      // when
      const got = await runXenaVm(action, run);
      // then
      expect(got).toBeNull();
      expect(appLogger.info).toHaveBeenCalledExactlyOnceWith('xena', 'vm command cancelled', { action });
      expect(appLogger.warn).not.toHaveBeenCalled();
    },
  );
});

describe('xenaRelease', () => {
  test.each([
    {
      name: 'a newer release',
      stdout: '{"version":1,"installed":"v0.5.64","latest":"v0.5.65","update_available":true}',
      want: { installed: 'v0.5.64', latest: 'v0.5.65', updateAvailable: true, error: null },
      warnings: 0,
    },
    {
      name: 'an offline check',
      stdout: '{"version":1,"installed":"v0.5.64","latest":"","update_available":false,"error":"offline"}',
      want: { installed: 'v0.5.64', latest: '', updateAvailable: false, error: 'offline' },
      warnings: 1,
    },
    {
      name: 'unreadable output',
      stdout: 'v0.5.64',
      want: {
        installed: '',
        latest: '',
        updateAvailable: false,
        error: 'checking for a Xena release: xena printed unreadable output',
      },
      warnings: 1,
    },
  ])('reads $name', async ({ stdout, want, warnings }) => {
    // given
    const run = exec(0, stdout);
    // when
    const got = await xenaRelease(run);
    // then
    expect(got).toEqual(want);
    expect(run).toHaveBeenCalledWith(['version', '--json'], null, 60_000);
    expect(appLogger.warn).toHaveBeenCalledTimes(warnings);
  });
});
