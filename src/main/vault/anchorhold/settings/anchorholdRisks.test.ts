import { describe, expect, test } from 'vitest';
import { anchorholdRisks } from './anchorholdRisks';

const tech = { name: 'tech', path: '~/tech', shared: true, recall: true };
const personal = { name: 'personal', path: '~/personal', shared: false, recall: false };
const base = {
  db: '~/.local/state/anchorhold/index.db',
  vaults: [personal, tech],
  recall: { enabled: true, min_similarity: 0.45 },
  search: { default_limit: 8 },
};

describe('anchorholdRisks', () => {
  test.each([
    { name: 'nothing for a safe change', next: { ...base, search: { default_limit: 3 } }, want: [] },
    {
      name: 'turning shared on',
      next: { ...base, vaults: [{ ...personal, shared: true }, tech] },
      want: ['shared turned on for personal'],
    },
    {
      name: 'turning a vault recall on',
      next: { ...base, vaults: [{ ...personal, recall: true }, tech] },
      want: ['recall turned on for personal'],
    },
    {
      name: 'turning recall on as a whole',
      old: { ...base, recall: { enabled: false } },
      next: base,
      want: ['recall turned on'],
    },
    {
      name: 'adding a vault',
      next: { ...base, vaults: [personal, tech, { name: 'new', path: '~/new' }] },
      want: ['vault new added'],
    },
    {
      name: 'changing a vault path',
      next: { ...base, vaults: [{ ...personal, path: '~/elsewhere' }, tech] },
      want: ['path changed for personal'],
    },
    {
      name: 'nothing for turning shared and recall off or removing a vault',
      next: { ...base, vaults: [{ ...tech, shared: false, recall: false }] },
      want: [],
    },
    {
      name: 'turning a vault recall on by leaving it out',
      next: { ...base, vaults: [{ name: 'personal', path: '~/personal', shared: false }, tech] },
      want: ['recall turned on for personal'],
    },
    {
      name: 'turning recall on by leaving out its section',
      old: { ...base, recall: { enabled: false } },
      next: { db: base.db, vaults: base.vaults },
      want: ['recall turned on'],
    },
    {
      name: 'turning recall on by leaving out enabled',
      old: { ...base, recall: { enabled: false } },
      next: { ...base, recall: { min_similarity: 0.45 } },
      want: ['recall turned on'],
    },
    {
      name: 'a renamed vault as added',
      next: { ...base, vaults: [{ ...personal, name: 'private' }, tech] },
      want: ['vault private added'],
    },
    {
      name: 'moving the index file',
      next: { ...base, db: '~/Sync/index.db' },
      want: ['index file moved'],
    },
    {
      name: 'every risk in one save',
      old: { ...base, recall: { enabled: false } },
      next: {
        ...base,
        vaults: [{ name: 'personal', path: '~/x', shared: true, recall: true }, tech, { name: 'new', path: '~/new' }],
      },
      want: [
        'path changed for personal',
        'shared turned on for personal',
        'recall turned on for personal',
        'vault new added',
        'recall turned on',
      ],
    },
  ])('lists $name', ({ old = base, next, want }) => {
    // given
    const [before, after] = [old, next];
    // when
    const risks = anchorholdRisks(before, after);
    // then
    expect(risks).toEqual(want);
  });
});
