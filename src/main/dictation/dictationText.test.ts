import { describe, expect, test } from 'vitest';
import { dictationText } from './dictationText';

describe('dictationText', () => {
  test.each([
    {
      name: 'trims and joins lines',
      raw: '  Fix the bug.\n Then run the tests. \n',
      want: 'Fix the bug. Then run the tests.',
    },
    { name: 'drops whisper markers', raw: '[BLANK_AUDIO]\n', want: '' },
    { name: 'drops markers between words', raw: 'Hello [MUSIC] there', want: 'Hello there' },
    { name: 'drops control characters', raw: 'stop\u001b[2Jnow\u0003', want: 'stop[2Jnow' },
    { name: 'drops a transcript of only sound tags', raw: ' (beeping)\n (music) ', want: '' },
    { name: 'keeps parentheses within speech', raw: 'call foo (with two args)', want: 'call foo (with two args)' },
    { name: 'keeps ordinary brackets', raw: 'call foo[0] please', want: 'call foo[0] please' },
  ])('$name', ({ raw, want }) => {
    // given
    const input = raw;
    // when
    const text = dictationText(input);
    // then
    expect(text).toBe(want);
  });
});
