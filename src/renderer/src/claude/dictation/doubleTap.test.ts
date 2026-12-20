import { describe, expect, test } from 'vitest';
import { doubleTap, type TapKey } from './doubleTap';

const down = (key: string, timeStamp: number, repeat = false): TapKey => ({ type: 'keydown', key, timeStamp, repeat });
const up = (key: string, timeStamp: number): TapKey => ({ type: 'keyup', key, timeStamp, repeat: false });

function feed(keys: readonly TapKey[]): boolean[] {
  const tap = doubleTap(400);
  return keys.map((k) => tap(k));
}

describe('doubleTap', () => {
  test.each([
    {
      name: 'two quick Ctrl taps',
      keys: [down('Control', 0), up('Control', 50), down('Control', 200), up('Control', 250)],
      want: [false, false, false, true],
    },
    {
      name: 'two slow Ctrl taps',
      keys: [down('Control', 0), up('Control', 50), down('Control', 600), up('Control', 650)],
      want: [false, false, false, false],
    },
    {
      name: 'Ctrl+C then a Ctrl tap',
      keys: [
        down('Control', 0),
        down('c', 20),
        up('c', 40),
        up('Control', 50),
        down('Control', 100),
        up('Control', 150),
      ],
      want: [false, false, false, false, false, false],
    },
    {
      name: 'a Ctrl tap, a letter, then a Ctrl tap',
      keys: [down('Control', 0), up('Control', 50), down('a', 80), down('Control', 100), up('Control', 150)],
      want: [false, false, false, false, false],
    },
    {
      name: 'a held Ctrl that repeats',
      keys: [
        down('Control', 0),
        down('Control', 30, true),
        up('Control', 50),
        down('Control', 100),
        up('Control', 150),
      ],
      want: [false, false, false, false, true],
    },
    {
      name: 'three quick taps fire once',
      keys: [
        down('Control', 0),
        up('Control', 50),
        down('Control', 100),
        up('Control', 150),
        down('Control', 200),
        up('Control', 250),
      ],
      want: [false, false, false, true, false, false],
    },
  ])('$name', ({ keys, want }) => {
    // given
    const events = keys;
    // when
    const fired = feed(events);
    // then
    expect(fired).toEqual(want);
  });
});
