import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { errorText } from '@shared/errors/errorText';
import { PlannerAnswers } from './PlannerAnswers';

const ANSWER = [
  'Nothing changed in Jira.',
  '',
  'MAPLE-REWORK: DIG-6 [bf7b0708]',
  'MAPLE-DROP: DIG-4 [bf7b0708]',
  '**MAPLE-DROP: DIG-5 [bf7b0708]**',
  '',
  '`MAPLE-BATCH: DIG-1, DIG-2`',
].join('\n');

function setup(...answers: (string | null | Error)[]) {
  const read = vi.fn((sessionId: string) => {
    const next = answers.shift() ?? null;
    return next instanceof Error ? Promise.reject(next) : Promise.resolve(sessionId === 's1' ? next : null);
  });
  const logger = { info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const planner = new PlannerAnswers(read, logger);
  const batch = vi.fn();
  const triage = vi.fn();
  planner.on('batch', batch);
  planner.on('triage', triage);
  return { planner, read, logger, batch, triage };
}

describe('PlannerAnswers', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('emits every mark and the batch of a finished answer', async () => {
    // given
    const { planner, read, batch, triage } = setup(ANSWER);
    // when
    await planner.stopped('DIG', 's1');
    // then
    expect(triage.mock.calls).toEqual([
      ['DIG', { kind: 'rework', key: 'DIG-6', plan: 'bf7b0708' }],
      ['DIG', { kind: 'drop', key: 'DIG-4', plan: 'bf7b0708' }],
      ['DIG', { kind: 'drop', key: 'DIG-5', plan: 'bf7b0708' }],
    ]);
    expect(batch.mock.calls).toEqual([['DIG', ['DIG-1', 'DIG-2']]]);
    expect(read).toHaveBeenCalledTimes(1);
  });

  test.each([
    { name: 'is not written yet', first: null },
    { name: 'is not the plan yet', first: 'Looking at the cards.' },
  ])('reads once more when the answer $name', async ({ first }) => {
    // given
    const { planner, read, batch } = setup(first, 'MAPLE-BATCH: none');
    // when
    const done = planner.stopped('DIG', 's1');
    await vi.advanceTimersByTimeAsync(1000);
    await done;
    // then
    expect(read).toHaveBeenCalledTimes(2);
    expect(batch.mock.calls).toEqual([['DIG', []]]);
  });

  test('an answer with no plan in it emits nothing', async () => {
    // given
    const { planner, batch, triage } = setup('Refined DIG-6.', 'Refined DIG-6.');
    // when
    const done = planner.stopped('DIG', 's1');
    await vi.advanceTimersByTimeAsync(1000);
    await done;
    // then
    expect(batch).not.toHaveBeenCalled();
    expect(triage).not.toHaveBeenCalled();
  });

  test('a repeated stop while the answer is being read does not read again', async () => {
    // given
    const { planner, read } = setup(ANSWER);
    // when
    await Promise.all([planner.stopped('DIG', 's1'), planner.stopped('DIG', 's1')]);
    // then
    expect(read).toHaveBeenCalledTimes(1);
  });

  test('a failed read is logged and the next stop reads again', async () => {
    // given
    const { planner, logger, batch } = setup(new Error('ssh gone'), ANSWER);
    // when
    await planner.stopped('DIG', 's1');
    await planner.stopped('DIG', 's1');
    // then
    expect(logger.warn).toHaveBeenCalledWith('session', 'failed', {
      operation: 'readPlannerAnswer',
      sessionId: 's1',
      error: errorText(new Error('ssh gone')),
    });
    expect(batch).toHaveBeenCalledTimes(1);
  });
});
