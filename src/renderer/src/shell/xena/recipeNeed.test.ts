import { recipeNeed } from './recipeNeed';

describe('recipeNeed', () => {
  test.each([
    { recipe: undefined, detail: 'no recipe', want: null },
    { recipe: { ok: true, detail: 'up to date' }, detail: 'up to date', want: null },
    ...[
      { detail: 'update in place with make vm-update: dotclaude, claude', want: 'update' },
      { detail: 'rebuild: image', want: 'rebuild' },
      { detail: 'update in place with make vm-update: claude; rebuild: image', want: 'rebuild' },
      { detail: 'not recorded, rebuild with make vm-rebuild to record it', want: 'rebuild' },
      { detail: 'timed out', want: null },
    ].map(({ detail, want }) => ({ recipe: { ok: false, detail }, detail, want })),
  ])('reads $detail as $want', ({ recipe, want }) => {
    // when
    const got = recipeNeed(recipe);
    // then
    expect(got).toBe(want);
  });
});
