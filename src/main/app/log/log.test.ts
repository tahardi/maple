import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import log from 'electron-log/node';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { appLogger, createLogger, logFailure, setLogSecrets, startLogging } from './log';

function setup() {
  const write = vi.fn<(level: 'info' | 'warn' | 'error', line: string) => void>();
  return { write, logger: createLogger(write) };
}

describe('createLogger', () => {
  afterEach(() => {
    setLogSecrets([]);
  });

  test('replaces a registered secret in the message and inside field values', () => {
    // given
    const { write, logger } = setup();
    setLogSecrets(['tok-3f9a1c77e2']);
    // when
    logger.info('jira', 'failed tok-3f9a1c77e2', { error: 'bad tok-3f9a1c77e2' });
    // then
    expect(write).toHaveBeenCalledWith('info', 'jira failed [redacted] error="bad [redacted]"');
  });

  test('replaces a Bearer credential inside a field value', () => {
    // given
    const { write, logger } = setup();
    // when
    logger.warn('gh', 'failed', { error: 'sent Bearer abc.def-123' });
    // then
    expect(write).toHaveBeenCalledWith('warn', 'gh failed error="sent Bearer [redacted]"');
  });

  test('writes the scope, message, and fields at info', () => {
    // given
    const { write, logger } = setup();
    // when
    logger.info('session', 'spawned', { tabId: 't1', args: ['--resume', 'abc'] });
    // then
    expect(write).toHaveBeenCalledWith('info', 'session spawned tabId=t1 args=--resume,abc');
  });

  test('quotes a string with a space', () => {
    // given
    const { write, logger } = setup();
    // when
    logger.info('session', 'spawned', { cwd: '/home/x/my dir' });
    // then
    expect(write).toHaveBeenCalledWith('info', 'session spawned cwd="/home/x/my dir"');
  });

  test.each([{ level: 'warn' as const }, { level: 'error' as const }])('writes $level at its level', ({ level }) => {
    // given
    const { write, logger } = setup();
    // when
    logger[level]('jira', 'failed', { operation: 'getCard' });
    // then
    expect(write).toHaveBeenCalledWith(level, 'jira failed operation=getCard');
  });

  test('drops secret fields', () => {
    // given
    const { write, logger } = setup();
    // when
    logger.info('jira', 'request', { token: 'x', tabId: 't' });
    // then
    expect(write).toHaveBeenCalledWith('info', 'jira request tabId=t');
  });

  test.each([
    {
      name: 'numbers, booleans, and null',
      fields: { code: 1, resumed: false, pr: null },
      want: 'code=1 resumed=false pr=null',
    },
    {
      name: 'an array item with a space',
      fields: { args: ['--settings', '/card DIG-1'] },
      want: 'args="--settings,/card DIG-1"',
    },
    { name: 'a nested object', fields: { pr: { state: 'OPEN' } }, want: 'pr={"state":"OPEN"}' },
    { name: 'a multi-line string', fields: { line: 'a\nb' }, want: 'line="a\\nb"' },
  ])('formats $name', ({ fields, want }) => {
    // given
    const { write, logger } = setup();
    // when
    logger.info('hook', 'received', fields);
    // then
    expect(write).toHaveBeenCalledWith('info', `hook received ${want}`);
  });

  test('writes no fields after the message when none are given', () => {
    // given
    const { write, logger } = setup();
    // when
    logger.info('config', 'loaded');
    // then
    expect(write).toHaveBeenCalledWith('info', 'config loaded');
  });
});

describe('logFailure', () => {
  test.each([
    {
      name: 'a sync throw',
      run: () => {
        throw new Error('opening tab: gone');
      },
    },
    { name: 'a rejection', run: () => Promise.reject(new Error('opening tab: gone')) },
  ])('logs $name at warn and rethrows', async ({ run }) => {
    // given
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    // when
    const got = Promise.resolve().then(() => logFailure(logger, 'session', { operation: 'tabs:resume' }, run));
    // then
    await expect(got).rejects.toThrow('opening tab: gone');
    expect(logger.warn).toHaveBeenCalledWith('session', 'failed', {
      operation: 'tabs:resume',
      error: 'opening tab: gone',
    });
  });

  test.each([
    { name: 'a sync value', run: () => 1 },
    { name: 'a resolved promise', run: () => Promise.resolve(1) },
  ])('returns $name without logging', async ({ run }) => {
    // given
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
    // when
    const got = await Promise.resolve(
      logFailure<number | Promise<number>>(logger, 'repo', { operation: 'repo:changes' }, run),
    );
    // then
    expect(got).toBe(1);
    expect(logger.warn).not.toHaveBeenCalled();
  });
});

type PackageLookup = { dependencies: { externalApi: { getAppPackageJson: () => unknown } } };

describe('startLogging', () => {
  let dir = '';

  afterEach(async () => {
    log.transports.file.level = false;
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    await rm(dir, { recursive: true, force: true });
  });

  test('writes main.log when no package.json names the app', async () => {
    // given
    dir = await mkdtemp(join(tmpdir(), 'maple-log-'));
    vi.stubEnv('MAPLE_CONFIG_DIR', dir);
    const lookup = (log as unknown as PackageLookup).dependencies.externalApi;
    vi.spyOn(lookup, 'getAppPackageJson').mockReturnValue(undefined);
    startLogging(false);
    // when
    appLogger.info('app', 'started');
    // then
    expect(await readFile(join(dir, 'logs', 'main.log'), 'utf8')).toContain('app started');
  });
});
