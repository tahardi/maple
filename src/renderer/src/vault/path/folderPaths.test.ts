import { describe, expect, test } from 'vitest';
import { folderPaths } from './folderPaths';

describe('folderPaths', () => {
  test.each([
    { name: 'vaults with no notes', folders: ['tech', 'personal'], notes: [], want: ['personal', 'tech'] },
    {
      name: 'every folder above each note',
      folders: ['personal'],
      notes: ['personal/Inbox.md', 'personal/Projects/Maple/Spike.md'],
      want: ['personal', 'personal/Projects', 'personal/Projects/Maple'],
    },
    {
      name: 'a made folder and the folders above it',
      folders: ['personal/Ideas/New'],
      notes: [],
      want: ['personal', 'personal/Ideas', 'personal/Ideas/New'],
    },
  ])('lists $name once each, sorted', ({ folders, notes, want }) => {
    // given
    // when
    const got = folderPaths(folders, notes);
    // then
    expect(got).toEqual(want);
  });
});
