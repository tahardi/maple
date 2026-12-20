import { describe, expect, test } from 'vitest';
import { distinctNames } from './distinctNames';

describe('distinctNames', () => {
  test.each([
    {
      name: 'keeps unique names short',
      paths: ['personal/Inbox.md', 'personal/Projects/Spike.md'],
      want: ['Inbox.md', 'Spike.md'],
    },
    {
      name: 'adds the folder that tells twins apart',
      paths: ['personal/Projects/Spike.md', 'personal/Ideas/Spike.md'],
      want: ['Spike.md · Projects', 'Spike.md · Ideas'],
    },
    {
      name: 'adds the vault when the folders match too',
      paths: ['personal/Projects/Spike.md', 'tech/Projects/Spike.md'],
      want: ['Spike.md · personal/Projects', 'Spike.md · tech/Projects'],
    },
    {
      name: 'reads vault tab paths',
      paths: ['vault:personal/Inbox.md', 'vault:tech/Inbox.md'],
      want: ['Inbox.md · personal', 'Inbox.md · tech'],
    },
    {
      name: 'names a file at the top next to a twin in a folder',
      paths: ['README.md', 'docs/README.md'],
      want: ['README.md', 'README.md · docs'],
    },
  ])('$name', ({ paths, want }) => {
    // when
    const got = distinctNames(paths);

    // then
    expect(paths.map((path) => got.get(path))).toEqual(want);
  });
});
