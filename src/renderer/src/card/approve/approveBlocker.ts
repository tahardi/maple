import type { Dot } from '@shared/types/tabs/dot';
import type { PrInfo } from '@shared/types/github/prInfo';
import type { Review } from '@shared/types/github/review';
import { prLabel } from '@shared/github/prLabel';

type ApproveBlockerInput = {
  dot: Dot;
  pr: PrInfo | null;
  open: readonly PrInfo[];
  review: Review | null;
  worktreeExists: boolean;
};

export function approveBlocker({ dot, pr, open, review, worktreeExists }: ApproveBlockerInput): string | null {
  if (!worktreeExists) {
    return 'No worktree';
  }
  if (dot === 'working') {
    return 'Agent is working';
  }
  if (open.length === 0 && pr?.state !== 'OPEN') {
    return pr === null ? 'No PR yet' : pr.state === 'MERGED' ? 'Already merged' : 'PR closed';
  }
  if (pr?.state === 'OPEN' && !open.some((p) => p.url === pr.url)) {
    return 'PR list not loaded';
  }
  const failing = open.find((p) => p.checks.failed > 0);
  if (failing !== undefined) {
    return `Checks are failing on ${prLabel(failing)}`;
  }
  if (pr?.state !== 'OPEN') {
    return null;
  }
  if (review === null) {
    return 'Review not loaded';
  }
  return pr.headSha !== review.headSha ? 'PR has new commits' : null;
}
