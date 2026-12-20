import { describe, expect, test } from 'vitest';
import { resetTime } from './resetTime';

const now = new Date(2026, 11, 20, 13, 10);

describe('resetTime', () => {
  test.each([
    ['resets 3pm', new Date(2026, 11, 20, 15, 0)],
    ["You've hit your limit · resets 3pm (America/Los_Angeles)", new Date(2026, 11, 20, 15, 0)],
    ['5-hour limit reached ∙ resets at 3:30 PM', new Date(2026, 11, 20, 15, 30)],
    ['resets 12am', new Date(2026, 11, 21, 0, 0)],
    ['resets 12pm', new Date(2026, 11, 21, 12, 0)],
    ['resets 9am', new Date(2026, 11, 21, 9, 0)],
    ['resets 1:10pm', new Date(2026, 11, 21, 13, 10)],
    ['resets 12:30am', new Date(2026, 11, 21, 0, 30)],
    ['Claude AI usage limit reached|1797786000', new Date(1797786000 * 1000)],
  ])('reads %j', (text, want) => {
    // when
    const got = resetTime(text, now);

    // then
    expect(got).toBe(want.getTime());
  });

  test.each([[null], [''], ['API Error: 429 rate limited'], ['resets 13pm'], ['resets 0am']])(
    'finds no time in %j',
    (text) => {
      // when
      const got = resetTime(text, now);

      // then
      expect(got).toBeNull();
    },
  );
});
