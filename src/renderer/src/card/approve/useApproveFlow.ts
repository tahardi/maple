import type { PrHead } from '@shared/types/github/prHead';
import type { PrInfo } from '@shared/types/github/prInfo';
import type { Review } from '@shared/types/github/review';
import { prLabel } from '@shared/github/prLabel';
import { errorText } from '@shared/errors/errorText';
import { useState } from 'react';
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

function samePin(sent: readonly PrHead[], now: PrHead): boolean {
  const before = sent.find((h) => h.url === now.url);
  return before === undefined || before.headSha === now.headSha;
}

export function useApproveFlow(
  tabId: string,
  review: Review | null,
  unviewed: number,
  undecided: number,
  blocked: boolean,
  shownUrl: string | null,
  open: readonly PrInfo[],
): ApproveFlow {
  const [error, setError] = useState<{ heads: readonly PrHead[]; message: string } | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [approving, setApproving] = useState(false);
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
    setError(null);
    const sent = heads;
    setApproving(true);
    window.maple.pr
      .approve(tabId, heads)
      .catch((err: unknown) => {
        setError({ heads: sent, message: errorText(err) });
      })
      .finally(() => {
        setApproving(false);
      });
  };

  return {
    error: error !== null && heads.every((h) => samePin(error.heads, h)) ? error.message : null,
    approving,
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
      setError(null);
    },
  };
}
