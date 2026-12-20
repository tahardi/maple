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
  const isTab = (tabId: string) => tabId === 't1' || tabId === 't2';
  const lookingUp = vi.fn<(tabId: string) => boolean>(() => false);
  const unfollow = followHookEvents(
    runner,
    '/home/dev/.xena/hooks.jsonl',
    isTab,
    lookingUp,
    onEvent,
    logger,
    () => clock,
  );
  return {
    lookingUp,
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
      sessionId: '0f8c2b1e-4d5a-4b6c-8e7f-9a0b1c2d3e4f',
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
    {
      name: 'a session id that is not a UUID',
      line: '{"tabId":"t1","event":"Stop","notificationType":null,"sessionId":"s1"}',
    },
    {
      name: 'a 129-character tab id',
      line: JSON.stringify({ tabId: 't'.repeat(129), event: 'Stop', notificationType: null }),
    },
    {
      name: 'a 65-character notification type',
      line: JSON.stringify({ tabId: 't1', event: 'Notification', notificationType: 'n'.repeat(65) }),
    },
    {
      name: 'a 65-character source',
      line: JSON.stringify({ tabId: 't1', event: 'SessionStart', notificationType: null, source: 's'.repeat(65) }),
    },
    {
      name: 'a 65-character task name',
      line: JSON.stringify({ tabId: 't1', event: 'Stop', notificationType: null, backgroundTasks: ['b'.repeat(65)] }),
    },
    {
      name: '51 background tasks',
      line: JSON.stringify({
        tabId: 't1',
        event: 'Stop',
        notificationType: null,
        backgroundTasks: Array(51).fill('shell'),
      }),
    },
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

  test('passes a StopFailure with its error type and message', () => {
    // given
    const { onEvent, logger, feed } = setup();
    const event: HookEvent = {
      tabId: 't1',
      event: 'StopFailure',
      notificationType: null,
      error: 'rate_limit',
      errorDetails: 'API Error: Rate limit reached',
    };

    // when
    feed(JSON.stringify(event));

    // then
    expect(onEvent).toHaveBeenCalledWith(event);
    expect(logger.info).toHaveBeenCalledWith('hook', 'received', event);
  });

  test('keeps fields at their length caps', () => {
    // given
    const { onEvent, feed } = setup();
    const event: HookEvent = {
      tabId: 't1',
      event: 'SessionStart',
      notificationType: 'n'.repeat(64),
      backgroundTasks: Array<string>(50).fill('b'.repeat(64)),
      sessionId: '0f8c2b1e-4d5a-4b6c-8e7f-9a0b1c2d3e4f',
      source: 's'.repeat(64),
      error: 'e'.repeat(64),
      errorDetails: 'd'.repeat(500),
    };

    // when
    feed(JSON.stringify(event));

    // then
    expect(onEvent).toHaveBeenCalledWith(event);
  });

  test.each([
    { field: 'error', value: 'e'.repeat(65) },
    { field: 'errorDetails', value: 'd'.repeat(501) },
  ])('drops a $field past its cap as malformed', ({ field, value }) => {
    // given
    const { onEvent, logger, feed } = setup();

    // when
    feed(JSON.stringify({ tabId: 't1', event: 'StopFailure', notificationType: null, [field]: value }));

    // then
    expect(onEvent).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith('hook', 'malformed', { dropped: 1 });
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
      () => false,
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

  test('drops a Stop for a tab whose lookup is still running and warns once', () => {
    // given
    const { lookingUp, onEvent, logger, feed } = setup();
    lookingUp.mockReturnValueOnce(false).mockReturnValue(true);

    // when
    for (let i = 0; i < 200; i++) {
      feed('{"tabId":"t1","event":"Stop","notificationType":null}');
    }

    // then
    expect(onEvent).toHaveBeenCalledOnce();
    expect(logger.info).toHaveBeenCalledOnce();
    expect(logger.info).toHaveBeenCalledWith('hook', 'received', {
      tabId: 't1',
      event: 'Stop',
      notificationType: null,
    });
    expect(logger.warn).toHaveBeenCalledOnce();
    expect(logger.warn).toHaveBeenCalledWith('hook', 'busy tab', { dropped: 1 });
    expect(lookingUp).toHaveBeenCalledWith('t1');
  });

  test('reports the dropped count on the next warning a minute later', () => {
    // given
    const { lookingUp, logger, feed, advance } = setup();
    lookingUp.mockReturnValueOnce(false).mockReturnValue(true);
    const stop = '{"tabId":"t1","event":"Stop","notificationType":null}';
    for (let i = 0; i < 200; i++) {
      feed(stop);
    }

    // when
    advance(60_000);
    feed(stop);

    // then
    expect(logger.warn).toHaveBeenCalledTimes(2);
    expect(logger.warn).toHaveBeenNthCalledWith(2, 'hook', 'busy tab', { dropped: 199 });
  });

  test.each([{ event: 'UserPromptSubmit' }, { event: 'Notification' }, { event: 'SessionStart' }])(
    'passes a $event through while the tab is looking up',
    ({ event }) => {
      // given
      const { lookingUp, onEvent, logger, feed } = setup();
      lookingUp.mockReturnValue(true);

      // when
      feed(`{"tabId":"t1","event":"${event}","notificationType":null}`);

      // then
      expect(onEvent).toHaveBeenCalledWith({ tabId: 't1', event, notificationType: null });
      expect(logger.warn).not.toHaveBeenCalled();
    },
  );

  test('drops a Stop for a tab that is not open without asking whether it is looking up', () => {
    // given
    const { lookingUp, logger, feed } = setup();

    // when
    feed('{"tabId":"ghost","event":"Stop","notificationType":null}');

    // then
    expect(lookingUp).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalledWith('hook', 'unknown tab', { dropped: 1 });
  });

  test('passes a Stop for another tab while one tab is looking up', () => {
    // given
    const { lookingUp, onEvent, feed } = setup();
    lookingUp.mockImplementation((tabId) => tabId === 't1');

    // when
    feed('{"tabId":"t2","event":"Stop","notificationType":null}');

    // then
    expect(onEvent).toHaveBeenCalledWith({ tabId: 't2', event: 'Stop', notificationType: null });
  });
});
