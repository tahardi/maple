import { describe, expect, test } from 'vitest';
import { cardPrompt } from './cardPrompt';

describe('cardPrompt', () => {
  test.each([
    { name: 'no failures', failures: [], want: '/card MPL-7' },
    {
      name: 'two failures',
      failures: ['/a: x', '/b: y'],
      want: '/card MPL-7\n\nMaple could not create these worktrees:\n- /a: x\n- /b: y',
    },
  ])('builds the card command: $name', ({ failures, want }) => {
    // given
    const key = 'MPL-7';
    // when
    const prompt = cardPrompt(key, failures);
    // then
    expect(prompt).toBe(want);
  });
});
