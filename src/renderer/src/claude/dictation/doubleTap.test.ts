import { doubleTap, type TapKey } from './doubleTap';

const down = (key: string, timeStamp: number, repeat = false): TapKey => ({ type: 'keydown', key, timeStamp, repeat });
const up = (key: string, timeStamp: number): TapKey => ({ type: 'keyup', key, timeStamp, repeat: false });
const press = (key: string, timeStamp: number): TapKey[] => [down(key, timeStamp), up(key, timeStamp + 50)];

describe('doubleTap', () => {
  test.each([
    {
      name: 'two quick Ctrl taps',
      keys: [...press('Control', 0), ...press('Control', 200)],
      want: [false, false, false, true],
    },
    {
      name: 'two Ctrl taps exactly 400 ms apart',
      keys: [...press('Control', 0), ...press('Control', 400)],
      want: [false, false, false, true],
    },
    {
      name: 'two Ctrl taps 401 ms apart',
      keys: [...press('Control', 0), ...press('Control', 401)],
      want: [false, false, false, false],
    },
    {
      name: 'two slow Ctrl taps',
      keys: [...press('Control', 0), ...press('Control', 600)],
      want: [false, false, false, false],
    },
    {
      name: 'Ctrl+C then a Ctrl tap',
      keys: [down('Control', 0), down('c', 20), up('c', 40), up('Control', 50), ...press('Control', 100)],
      want: [false, false, false, false, false, false],
    },
    {
      name: 'a Ctrl tap, a letter, then a Ctrl tap',
      keys: [...press('Control', 0), down('a', 80), ...press('Control', 100)],
      want: [false, false, false, false, false],
    },
    {
      name: 'a held Ctrl that repeats',
      keys: [down('Control', 0), down('Control', 30, true), up('Control', 50), ...press('Control', 100)],
      want: [false, false, false, false, true],
    },
    {
      name: 'a Ctrl tap, then a held Ctrl that repeats',
      keys: [...press('Control', 0), down('Control', 100), down('Control', 130, true), up('Control', 150)],
      want: [false, false, false, false, false],
    },
    {
      name: 'three quick taps fire once',
      keys: [...press('Control', 0), ...press('Control', 100), ...press('Control', 200)],
      want: [false, false, false, true, false, false],
    },
  ])('$name', ({ keys, want }) => {
    // given
    const tap = doubleTap(400);
    // when
    const fired = keys.map((key) => tap(key));
    // then
    expect(fired).toEqual(want);
  });
});
