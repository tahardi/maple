import type { PrHead } from '@shared/types/github/prHead';
import type { PrInfo } from '@shared/types/github/prInfo';
import type { Review } from '@shared/types/github/review';
import { prLabel } from '@shared/github/prLabel';
import { errorText } from '@shared/errors/errorText';
import { useState } from 'react';
import { useWorktreeState } from '../useWorktreeState';
import { approveConfirm } from './approveConfirm';

export type ApproveFlow = {
  error: string | null;
  approving: boolean;
  dialog: { title: string; body: string; danger: boolean } | null;
  approve: () => void;
  confirm: () => void;
  cancel: () => void;
  clearError: () => void;
};

export function useApproveFlow(
  tabId: string,
  worktreePath: string | null,
  review: Review | null,
  unviewed: number,
  undecided: number,
  blocked: boolean,
  shownUrl: string | null,
  open: readonly PrInfo[],
): ApproveFlow {
  const [error, setError] = useWorktreeState<{ headSha: string | null; message: string } | null>(worktreePath, null);
  const [pending, setPending] = useState<string | null>(null);
  const [merging, setMerging] = useState<ReadonlySet<string | null>>(new Set());
  const headSha = review?.headSha ?? null;
  const items = open.flatMap((pr) => {
    const sha = pr.url === shownUrl ? headSha : pr.headSha;
    return sha === null ? [] : [{ url: pr.url, headSha: sha, label: prLabel(pr) }];
  });
  const heads: PrHead[] = items.map(({ url, headSha: sha }) => ({ url, headSha: sha }));
  const key = heads.map((h) => `${h.url}@${h.headSha}`).join(' ');
  if (blocked && pending !== null) {
    setPending(null);
  }
  const asking = items.length > 0 && items.length === open.length && pending === key && !blocked;

  const send = () => {
    setError(() => null);
    const path = worktreePath;
    const sha = headSha;
    setMerging((now) => new Set(now).add(path));
    window.maple.pr
      .approve(tabId, heads)
      .catch((err: unknown) => {
        setError(() => ({ headSha: sha, message: errorText(err) }));
      })
      .finally(() => {
        setMerging((now) => {
          const next = new Set(now);
          next.delete(path);
          return next;
        });
      });
  };

  return {
    error: error !== null && error.headSha === headSha ? error.message : null,
    approving: merging.has(worktreePath),
    dialog: asking
      ? approveConfirm({
          prs: items,
          undecided,
          unviewed,
        })
      : null,
    approve: () => {
      setPending(key);
    },
    confirm: () => {
      setPending(null);
      if (asking) {
        send();
      }
    },
    cancel: () => {
      setPending(null);
    },
    clearError: () => {
      setError(() => null);
    },
  };
}
