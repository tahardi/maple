import { describe, expect, test, vi } from 'vitest';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import { saveDirection } from './saveDirection';

describe('saveDirection', () => {
  test('writes the direction onto the matching project only', async () => {
    // given
    const raw = { worktreesDir: '~/wts', projects: [{ jiraKey: 'DIG' }, { jiraKey: 'MPL', direction: 'old' }] };
    const save = vi.fn(() => Promise.resolve(null));
    fakeMaple({ config: { raw: vi.fn(() => Promise.resolve({ raw, error: null })), save } });
    // when
    await saveDirection('MPL', 'new way');
    // then
    expect(save).toHaveBeenCalledWith({
      worktreesDir: '~/wts',
      projects: [{ jiraKey: 'DIG' }, { jiraKey: 'MPL', direction: 'new way' }],
    });
  });

  test.each([
    { name: 'the config cannot be read', raw: null, failed: null, message: 'saving direction: bad yaml' },
    {
      name: 'the save fails',
      raw: { projects: [{ jiraKey: 'MPL' }] },
      failed: 'denied',
      message: 'saving direction: denied',
    },
    {
      name: 'the config takes its projects from a base',
      raw: { base: '~/base.json' },
      failed: null,
      message: 'saving direction: config.json does not list MPL',
    },
  ])('throws when $name', async ({ raw, failed, message }) => {
    // given
    fakeMaple({
      config: {
        raw: vi.fn(() => Promise.resolve({ raw, error: 'bad yaml' })),
        save: vi.fn(() => Promise.resolve(failed)),
      },
    });
    // when
    const result = saveDirection('MPL', 'x');
    // then
    await expect(result).rejects.toThrow(message);
  });
});
