import type { PrInfo } from '@shared/types/github/prInfo';
import type { PrPoller } from './PrPoller';

export async function worktreePrs(
  latest: PrPoller['latest'],
  tabId: string,
  worktrees: readonly string[],
): Promise<PrInfo[]> {
  const polls = await Promise.all(worktrees.map((path) => latest(tabId, path)));
  const open = new Map<string, PrInfo>();
  for (const { data, error } of polls) {
    if (data === null && error !== null) {
      throw new Error(`listing open PRs: ${error}`);
    }
    if (data?.state === 'OPEN' && !open.has(data.url)) {
      open.set(data.url, data);
    }
  }
  return [...open.values()];
}
