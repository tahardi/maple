import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { HookEvent } from '@shared/types/tabs/hookEvent';
import type { Logger } from '@main/app/log/log';
import { LimitResume, MAX_WAIT_MS, MIN_WAIT_MS, RESUME_PROMPT } from './LimitResume';

const failure = (tabId: string, errorDetails: string | null = null, error = 'rate_limit'): HookEvent => ({
  tabId,
  event: 'StopFailure',
  notificationType: null,
  error,
  errorDetails,
});

const prompt = (tabId: string): HookEvent => ({ tabId, event: 'UserPromptSubmit', notificationType: null });

const logger = (): Logger => ({ info: vi.fn(), warn: vi.fn(), error: vi.fn() });

function setup(alive: (tabId: string) => boolean = () => true) {
  const sendPrompt = vi.fn();
  const resume = new LimitResume({ sessions: { isAlive: alive, sendPrompt }, logger: logger() });
  return { resume, sendPrompt };
}

describe('LimitResume', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 20, 13, 10));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('resumes every limited session a minute after the stated reset', () => {
    // given
    const { resume, sendPrompt } = setup();
    resume.hook(failure('a', 'resets 3pm'));
    resume.hook(failure('b', 'resets 3pm'));

    // when
    vi.advanceTimersByTime(110 * 60_000);

    // then
    expect(sendPrompt).not.toHaveBeenCalled();
    vi.advanceTimersByTime(61_000);
    expect(sendPrompt.mock.calls).toEqual([
      ['a', RESUME_PROMPT],
      ['b', RESUME_PROMPT],
    ]);
  });

  test('retries after the shortest wait when the message has no reset time', () => {
    // given
    const { resume, sendPrompt } = setup();
    resume.hook(failure('a'));

    // when
    vi.advanceTimersByTime(MIN_WAIT_MS);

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
    vi.advanceTimersByTime(MIN_WAIT_MS);

    // then
    expect(sendPrompt.mock.calls).toEqual([['b', RESUME_PROMPT]]);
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
