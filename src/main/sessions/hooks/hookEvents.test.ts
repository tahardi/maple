import type { HookEvent } from '@shared/types/tabs/hookEvent';
import { describe, expect, test, vi } from 'vitest';
import type { Runner } from '@main/remote/runner';
import { followHookEvents } from './hookEvents';

function setup(start = 0) {
  let clock = start;
  const stop = vi.fn();
  let feed: (line: string) => void = () => undefined;
  const follow = vi.fn((_path: string, onLine: (line: string) => void) => {
    feed = onLine;
    return stop;
  });
  const runner = { follow } as unknown as Runner;
  const onEvent = vi.fn<(e: HookEvent) => void>();
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const isTab = (tabId: string) => tabId === 't1';
  const unfollow = followHookEvents(runner, '/home/dev/.xena/hooks.jsonl', isTab, onEvent, logger, () => clock);
  return {
    follow,
    advance: (ms: number) => {
      clock += ms;
    },
    stop,
    onEvent,
    logger,
    unfollow,
    feed: (line: string) => {
      feed(line);
    },
  };
}

describe('followHookEvents', () => {
  test('follows the events file and emits valid events', () => {
    // given
    const { follow, onEvent, logger, feed } = setup();

    // when
    feed('{"tabId":"t1","event":"Stop","notificationType":null}');

    // then
    const event = { tabId: 't1', event: 'Stop', notificationType: null };
    expect(follow).toHaveBeenCalledWith('/home/dev/.xena/hooks.jsonl', expect.any(Function));
    expect(onEvent).toHaveBeenCalledWith(event);
    expect(logger.info).toHaveBeenCalledWith('hook', 'received', event);
  });

  test('keeps the background tasks, cron count, session id, and source', () => {
    // given
    const { onEvent, feed } = setup();
    const event: HookEvent = {
      tabId: 't1',
      event: 'SessionStart',
      notificationType: null,
      backgroundTasks: ['shell'],
      crons: 2,
      sessionId: 's1',
      source: 'resume',
    };

    // when
    feed(JSON.stringify(event));

    // then
    expect(onEvent).toHaveBeenCalledWith(event);
  });

  const long = 'x'.repeat(70_000);

  test.each([
    { name: 'malformed JSON', line: '{"tabId":' },
    { name: 'the unknown event "Start"', line: '{"tabId":"t1","event":"Start","notificationType":null}' },
    { name: 'a missing tabId', line: '{"event":"Stop","notificationType":null}' },
    {
      name: 'non-string background tasks',
      line: '{"tabId":"t1","event":"Stop","notificationType":null,"backgroundTasks":[1]}',
    },
    { name: 'a string cron count', line: '{"tabId":"t1","event":"Stop","notificationType":null,"crons":"2"}' },
    { name: 'a 70,000-character line', line: long, log: ['dropped', { dropped: 1 }] },
  ])('drops $name', ({ line, log = ['malformed', { dropped: 1 }] }) => {
    // given
    const { onEvent, logger, feed } = setup();

    // when
    feed(line);

    // then
    expect(onEvent).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith('hook', ...log);
  });

  test('keeps a line of exactly the cap and drops one character more', () => {
    // given
    const { logger, feed } = setup();

    // when
    feed('x'.repeat(65_536));
    feed('x'.repeat(65_537));

    // then
    expect(logger.warn).toHaveBeenNthCalledWith(1, 'hook', 'malformed', { dropped: 1 });
    expect(logger.warn).toHaveBeenNthCalledWith(2, 'hook', 'dropped', { dropped: 1 });
  });

  test('warns and follows nothing when the runner refuses to follow', () => {
    // given
    const runner = {
      follow: () => {
        throw new Error('reaching the VM: no remote');
      },
    } as unknown as Runner;
    const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };

    // when
    const stop = followHookEvents(
      runner,
      '/f',
      () => true,
      () => undefined,
      logger,
    );

    // then
    expect(logger.warn).toHaveBeenCalledWith('hook', 'failed', {
      operation: 'follow',
      error: 'reaching the VM: no remote',
    });
    expect(stop).not.toThrow();
  });

  test('drops events for unknown tabs without logging or handing them on', () => {
    // given
    const { onEvent, logger, feed } = setup();

    // when
    feed('{"tabId":"ghost","event":"Stop","notificationType":null}');

    // then
    expect(onEvent).not.toHaveBeenCalled();
    expect(logger.info).not.toHaveBeenCalled();
  });

  test('warns about dropped unknown-tab events at most once a minute, with the count', () => {
    // given
    const { logger, feed, advance } = setup(1_000_000);
    const ghost = '{"tabId":"ghost","event":"Stop","notificationType":null}';

    // when
    feed(ghost);
    feed(ghost);
    advance(59_999);
    feed(ghost);
    advance(1);
    feed(ghost);

    // then
    expect(logger.warn).toHaveBeenCalledTimes(2);
    expect(logger.warn).toHaveBeenNthCalledWith(1, 'hook', 'unknown tab', { dropped: 1 });
    expect(logger.warn).toHaveBeenNthCalledWith(2, 'hook', 'unknown tab', { dropped: 3 });
  });

  test.each([
    { name: 'malformed', line: '{"tabId":' },
    { name: 'dropped', line: 'x'.repeat(70_000) },
  ])('warns about $name lines at most once a minute, with the count and no line text', ({ name, line }) => {
    // given
    const { logger, feed, advance } = setup(1_000_000);

    // when
    feed(line);
    feed(line);
    advance(59_999);
    feed(line);
    advance(1);
    feed(line);

    // then
    expect(logger.warn).toHaveBeenCalledTimes(2);
    expect(logger.warn).toHaveBeenNthCalledWith(1, 'hook', name, { dropped: 1 });
    expect(logger.warn).toHaveBeenNthCalledWith(2, 'hook', name, { dropped: 3 });
  });

  test('ignores blank lines silently', () => {
    // given
    const { onEvent, logger, feed } = setup();

    // when
    feed('');
    feed('   ');

    // then
    expect(onEvent).not.toHaveBeenCalled();
    expect(logger.warn).not.toHaveBeenCalled();
  });

  test('the returned function stops following', () => {
    // given
    const { stop, unfollow } = setup();

    // when
    unfollow();

    // then
    expect(stop).toHaveBeenCalledOnce();
  });
});
