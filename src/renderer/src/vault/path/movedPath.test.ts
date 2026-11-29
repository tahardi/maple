import { movedPath } from './movedPath';

describe('movedPath', () => {
  test.each([
    {
      name: 'the moved path becomes the new path',
      path: 'Projects/Maple',
      from: 'Projects/Maple',
      to: 'Maple',
      want: 'Maple',
    },
    {
      name: 'a path inside the moved folder follows it',
      path: 'Projects/Maple/Spike.md',
      from: 'Projects/Maple',
      to: 'Maple',
      want: 'Maple/Spike.md',
    },
    {
      name: 'a sibling that only shares the prefix stays put',
      path: 'Projects/Maple2.md',
      from: 'Projects/Maple',
      to: 'Maple',
      want: 'Projects/Maple2.md',
    },
    { name: 'an unrelated path stays put', path: 'Inbox.md', from: 'Projects/Maple', to: 'Maple', want: 'Inbox.md' },
  ])('$name', ({ path, from, to, want }) => {
    // given
    const input = path;
    // when
    const got = movedPath(input, from, to);
    // then
    expect(got).toBe(want);
  });
});
