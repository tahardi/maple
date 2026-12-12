import type { PrInfo } from '@shared/types/github/prInfo';
import { prLabel } from '@shared/github/prLabel';
import { prRepo } from '@shared/github/prRepo';
import { errorText } from '@shared/errors/errorText';

export async function mergeAll(
  prs: readonly PrInfo[],
  projectRepo: string,
  merge: (pr: PrInfo) => Promise<void>,
): Promise<void> {
  const isProject = (pr: PrInfo): number => (prRepo(pr.url) === projectRepo ? 1 : 0);
  const ordered = [...prs].sort((a, b) => isProject(a) - isProject(b));
  for (const [index, pr] of ordered.entries()) {
    try {
      await merge(pr);
    } catch (err) {
      const merged = ordered.slice(0, index).map(prLabel).join(', ') || 'none';
      const rest = ordered.slice(index + 1).map(prLabel);
      const notTried = rest.length === 0 ? '' : `; not tried: ${rest.join(', ')}`;
      throw new Error(`approving PRs: merged ${merged}; ${prLabel(pr)} failed: ${errorText(err)}${notTried}`);
    }
  }
}
