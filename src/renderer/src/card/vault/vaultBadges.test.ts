import { describe, expect, test } from 'vitest';
import type { FolderBadge } from '@renderer/card/viewer/tree/folderBadge';
import { vaultBadges } from './vaultBadges';

describe('vaultBadges', () => {
  test.each<{ name: string; shared: boolean; recall: boolean; want: [string, FolderBadge[]][] }>([
    { name: 'gives a private vault with recall on no badges', shared: false, recall: true, want: [] },
    {
      name: 'gives a shared vault a Shared badge',
      shared: true,
      recall: true,
      want: [['v', [{ label: 'Shared', tone: 'warning' }]]],
    },
    {
      name: 'gives a vault with recall off a No recall badge',
      shared: false,
      recall: false,
      want: [['v', [{ label: 'No recall', tone: 'neutral' }]]],
    },
    {
      name: 'gives a shared vault with recall off both badges, Shared first',
      shared: true,
      recall: false,
      want: [
        [
          'v',
          [
            { label: 'Shared', tone: 'warning' },
            { label: 'No recall', tone: 'neutral' },
          ],
        ],
      ],
    },
  ])('$name', ({ shared, recall, want }) => {
    // given
    const vault = { name: 'v', shared, recall, save: false };
    // when
    const badges = vaultBadges([vault]);
    // then
    expect([...badges]).toEqual(want);
  });
});
