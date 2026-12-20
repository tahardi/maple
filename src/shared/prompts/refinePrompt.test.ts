import { describe, expect, test } from 'vitest';
import { refinePrompt } from './refinePrompt';

describe('refinePrompt', () => {
  test.each([
    { keys: [], direction: '', expected: '/refine DIG' },
    { keys: ['DIG-1', 'DIG-2'], direction: '', expected: '/refine DIG DIG-1 DIG-2' },
    { keys: ['DIG-1'], direction: 'Focus on\n  vault search ', expected: '/refine DIG DIG-1 -- Focus on vault search' },
    { keys: [], direction: 'Ship it', expected: '/refine DIG -- Ship it' },
  ])('builds $expected', ({ keys, direction, expected }) => {
    // given
    const projectKey = 'DIG';
    // when
    const prompt = refinePrompt(projectKey, keys, direction);
    // then
    expect(prompt).toBe(expected);
  });
});
