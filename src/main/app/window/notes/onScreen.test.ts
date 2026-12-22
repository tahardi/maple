import { describe, expect, test } from 'vitest';
import { onScreen } from './onScreen';

const left = { x: 0, y: 0, width: 2560, height: 1440 };
const right = { x: 2560, y: 0, width: 2560, height: 1440 };

describe('onScreen', () => {
  test.each([
    { name: 'inside the left monitor', bounds: { x: 100, y: 100, width: 760, height: 960 }, want: true },
    { name: 'inside the right monitor', bounds: { x: 3000, y: 200, width: 760, height: 960 }, want: true },
    { name: 'across both monitors', bounds: { x: 2200, y: 0, width: 760, height: 960 }, want: true },
    { name: 'on a monitor that is gone', bounds: { x: 5200, y: 100, width: 760, height: 960 }, want: false },
    { name: 'above every monitor', bounds: { x: 100, y: -1200, width: 760, height: 960 }, want: false },
    { name: 'touching the last monitor edge', bounds: { x: 5120, y: 100, width: 760, height: 960 }, want: false },
  ])('$name is $want', ({ bounds, want }) => {
    // when
    const got = onScreen(bounds, [left, right]);

    // then
    expect(got).toBe(want);
  });
});
