import type { XenaStatus } from '@shared/types/app/xenaStatus';

export const IN_PLACE = 'update in place with make vm-update: ';

export function recipeNeed(recipe: XenaStatus['vmRecipe']): 'update' | 'rebuild' | null {
  if (recipe === undefined || recipe.ok) {
    return null;
  }
  if (recipe.detail.includes('rebuild')) {
    return 'rebuild';
  }
  return recipe.detail.startsWith(IN_PLACE) ? 'update' : null;
}
