import { polkitAuthorize } from './polkitAuthorize';
import type { Authorize } from './saveConfig';
import { touchAuthorize } from './touchAuthorize';

export async function authorizeChange(
  keys: readonly string[],
  steps: readonly Authorize[] = [polkitAuthorize, touchAuthorize],
): Promise<boolean> {
  for (const step of steps) {
    if (!(await step(keys))) {
      return false;
    }
  }
  return true;
}
