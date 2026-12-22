import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { HookEvent } from '@shared/types/tabs/hookEvent';
import type { Logger } from '@main/app/log/log';
import { LimitResume, MAX_WAIT_MS, RESUME_PROMPT } from './LimitResume';

const failure = (tabId: string, errorDetails: string | null = null, error = 'rate_limit'): HookEvent => ({
  tabId,
  event: 'StopFailure',
  notificationType: null,
  error,
  errorDetails,
});

const prompt = (tabId: string): HookEvent => ({ tabId, event: 'UserPromptSubmit', notificationType: null });

const finished = (tabId: string): HookEvent => ({ tabId, event: 'Stop', notificationType: null });

const RETRY_MS = 15 * 60_000;
const GIVE_UP_MS = 3 * 60 * 60_000;

function setup(alive: (tabId: string) => boolean = () => true, retryMs = RETRY_MS, giveUpMs = GIVE_UP_MS) {
  const logger: Logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const sendPrompt = vi.fn((tabId: string) => {
    resume.hook(prompt(tabId));
  });
  const resume: LimitResume = new LimitResume({
    sessions: { isAlive: alive, sendPrompt },
    retryMs: () => retryMs,
    giveUpMs: () => giveUpMs,
    logger,
  });
  return { resume, sendPrompt, logger };
}

function blindRounds(resume: LimitResume, rounds: number, retryMs = RETRY_MS): void {
  for (let i = 0; i < rounds; i += 1) {
    resume.hook(failure('a'));
    vi.advanceTimersByTime(retryMs);
  }
}

describe('LimitResume', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 20, 13, 10));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test.each([
    { minutes: 110, want: [] },
    {
      minutes: 111,
      want: [
        ['a', RESUME_PROMPT],
        ['b', RESUME_PROMPT],
      ],
    },
  ])('resumes every limited session a minute after the stated reset, at $minutes minutes', ({ minutes, want }) => {
    // given
    const { resume, sendPrompt } = setup();
    resume.hook(failure('a', 'resets 3pm'));
    resume.hook(failure('b', 'resets 3pm'));

    // when
    vi.advanceTimersByTime(minutes * 60_000 + 1000);

    // then
    expect(sendPrompt.mock.calls).toEqual(want);
  });

  test('a later failure resets the shared wait for every limited session', () => {
    // given
    const { resume, sendPrompt } = setup();
    resume.hook(failure('a', 'resets 3pm'));
    vi.advanceTimersByTime(60_000);
    resume.hook(failure('b'));

    // when
    vi.advanceTimersByTime(RETRY_MS);

    // then
    expect(sendPrompt.mock.calls).toEqual([
      ['a', RESUME_PROMPT],
      ['b', RESUME_PROMPT],
    ]);
  });

  test.each([
    { name: 'a reset time under the shortest wait', details: 'resets at 1:15 PM', ms: RETRY_MS - 1, want: [] },
    {
      name: 'a reset time under the shortest wait',
      details: 'resets at 1:15 PM',
      ms: RETRY_MS,
      want: [['a', RESUME_PROMPT]],
    },
    {
      name: 'a reset time already past',
      details: 'Claude AI usage limit reached|1700000000',
      ms: RETRY_MS - 1,
      want: [],
    },
    {
      name: 'a reset time already past',
      details: 'Claude AI usage limit reached|1700000000',
      ms: RETRY_MS,
      want: [['a', RESUME_PROMPT]],
    },
  ])('waits the shortest wait for $name, checked at $ms ms', ({ details, ms, want }) => {
    // given
    const { resume, sendPrompt } = setup();
    resume.hook(failure('a', details));

    // when
    vi.advanceTimersByTime(ms);

    // then
    expect(sendPrompt.mock.calls).toEqual(want);
  });

  test('retries after the shortest wait when the message has no reset time', () => {
    // given
    const { resume, sendPrompt } = setup();
    resume.hook(failure('a'));

    // when
    vi.advanceTimersByTime(RETRY_MS);

    // then
    expect(sendPrompt).toHaveBeenCalledWith('a', RESUME_PROMPT);
  });

  test('waits no longer than the longest wait', () => {
    // given
    const { resume, sendPrompt } = setup();
    resume.hook(failure('a', 'resets 9am'));

    // when
    vi.advanceTimersByTime(MAX_WAIT_MS);

    // then
    expect(sendPrompt).toHaveBeenCalledWith('a', RESUME_PROMPT);
  });

  test('resumes each session once', () => {
    // given
    const { resume, sendPrompt } = setup();
    resume.hook(failure('a'));

    // when
    vi.advanceTimersByTime(MAX_WAIT_MS * 2);

    // then
    expect(sendPrompt).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['another failure type', [failure('a', null, 'server_error')]],
    ['a prompt typed before the reset', [failure('a'), prompt('a')]],
  ])('leaves a session alone after %s', (_name, events) => {
    // given
    const { resume, sendPrompt } = setup();
    for (const e of events) {
      resume.hook(e);
    }

    // when
    vi.advanceTimersByTime(MAX_WAIT_MS);

    // then
    expect(sendPrompt).not.toHaveBeenCalled();
  });

  test('skips sessions that have closed', () => {
    // given
    const { resume, sendPrompt } = setup((tabId) => tabId === 'b');
    resume.hook(failure('a'));
    resume.hook(failure('b'));

    // when
    vi.advanceTimersByTime(RETRY_MS);

    // then
    expect(sendPrompt.mock.calls).toEqual([['b', RESUME_PROMPT]]);
  });

  test('forgets a closed session once its wait ends', () => {
    // given
    let alive = false;
    const { resume, sendPrompt } = setup(() => alive);
    resume.hook(failure('a'));
    vi.advanceTimersByTime(RETRY_MS);
    alive = true;
    resume.hook(failure('b'));

    // when
    vi.advanceTimersByTime(RETRY_MS);

    // then
    expect(sendPrompt.mock.calls).toEqual([['b', RESUME_PROMPT]]);
  });

  test.each([
    { name: '15 minute retries for 3 hours', retry: RETRY_MS, giveUp: GIVE_UP_MS, want: 12 },
    { name: '10 minute retries for 1 hour', retry: 10 * 60_000, giveUp: 60 * 60_000, want: 6 },
  ])('gives up after $name with no reset time', ({ retry, giveUp, want }) => {
    // given
    const { resume, sendPrompt, logger } = setup(() => true, retry, giveUp);

    // when
    blindRounds(resume, want + 1, retry);

    // then
    expect(sendPrompt).toHaveBeenCalledTimes(want);
    expect(logger.warn).toHaveBeenCalledWith('session', 'gave up after usage limit', { tabId: 'a' });
  });

  test.each([
    { name: 'a prompt typed by hand', event: prompt('a') },
    { name: 'a finished turn', event: finished('a') },
  ])('$name restarts the give-up time', ({ event }) => {
    // given
    const { resume, sendPrompt } = setup();
    blindRounds(resume, 11);
    resume.hook(event);

    // when
    blindRounds(resume, 4);

    // then
    expect(sendPrompt).toHaveBeenCalledTimes(15);
  });

  test('stop cancels the pending resume', () => {
    // given
    const { resume, sendPrompt } = setup();
    resume.hook(failure('a'));

    // when
    resume.stop();
    vi.advanceTimersByTime(MAX_WAIT_MS);

    // then
    expect(sendPrompt).not.toHaveBeenCalled();
  });
});
