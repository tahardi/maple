import type { PrInfo } from '@shared/types/github/prInfo';
import { batchKey, type BatchResult } from './prBatch';

export function cardPrs(repos: readonly string[], branches: readonly string[], batch: BatchResult): PrInfo[] | Error {
  const list: PrInfo[] = [];
  for (const repo of repos) {
    const found: PrInfo[] = [];
    for (const branch of branches) {
      const prs = batch.get(batchKey({ repo, branch })) ?? [];
      if (prs instanceof Error) {
        return prs;
      }
      found.push(...prs);
    }
    const newest = [...found].sort((a, b) => b.number - a.number);
    const pick = newest.find((pr) => pr.state === 'OPEN') ?? newest.at(0);
    if (pick !== undefined) {
      list.push(pick);
    }
  }
  return list;
}
