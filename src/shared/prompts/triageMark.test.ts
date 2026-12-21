import { describe, expect, test } from 'vitest';
import { parseTriageMark } from './triageMark';

describe('parseTriageMark', () => {
  test.each([
    { line: 'MAPLE-REWORK: DIG-4', expected: { kind: 'rework', key: 'DIG-4' } },
    { line: 'MAPLE-DROP: DIG-12', expected: { kind: 'drop', key: 'DIG-12' } },
    { line: '⏺ MAPLE-DROP: DIG-12  ', expected: { kind: 'drop', key: 'DIG-12' } },
    { line: '  MAPLE-REWORK: DIG-4', expected: { kind: 'rework', key: 'DIG-4' } },
    { line: 'MAPLE-DROP: DIG-12 [ab12cd34]', expected: { kind: 'drop', key: 'DIG-12', plan: 'ab12cd34' } },
    { line: 'MAPLE-DROP: DIG-12 ab12cd34', expected: null },
    { line: 'MAPLE-DROP: <key> [ab12cd34]', expected: null },
    { line: 'MAPLE-DROP: <key>', expected: null },
    { line: 'MAPLE-DROP: mpl-608', expected: null },
    { line: 'MAPLE-DROP: DIG-1, DIG-2', expected: null },
    { line: 'MAPLE-DROP: dig-1', expected: null },
    { line: 'say MAPLE-DROP: DIG-1', expected: null },
    { line: 'no marker here', expected: null },
  ])('parses $line', ({ line, expected }) => {
    // given
    const text = line;
    // when
    const mark = parseTriageMark(text);
    // then
    expect(mark).toEqual(expected);
  });
});
