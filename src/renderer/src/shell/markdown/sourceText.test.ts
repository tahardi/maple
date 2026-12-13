import { sourceText } from './sourceText';

describe('sourceText', () => {
  test.each([
    { name: 'a missing node', node: undefined, want: '' },
    { name: 'a text node', node: { type: 'text', value: 'make try' }, want: 'make try' },
    {
      name: 'nested children',
      node: {
        type: 'element',
        children: [
          { type: 'element', children: [{ type: 'text', value: 'make ' }] },
          { type: 'text', value: 'try' },
        ],
      },
      want: 'make try',
    },
    {
      name: 'a trailing newline',
      node: { type: 'text', value: 'make try\nmake pre-pr\n' },
      want: 'make try\nmake pre-pr',
    },
  ])('returns the text of $name', ({ node, want }) => {
    // when
    const got = sourceText(node);
    // then
    expect(got).toBe(want);
  });
});
