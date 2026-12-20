import { useState } from 'react';
import { errorText } from '@shared/errors/errorText';
import { prLabel } from '@shared/github/prLabel';
import type { Fetched } from '@shared/types/app/fetched';
import type { PrInfo } from '@shared/types/github/prInfo';
import type { ReviewDrafts } from '@shared/types/reviews/reviewDrafts';
import type { ReviewEvent } from '@shared/types/reviews/reviewEvent';
import type { Dot } from '@shared/types/tabs/dot';
import { Button } from '@renderer/shell/blocks/Button';
import { Notice } from '@renderer/shell/blocks/Notice';
import { ConfirmDialog } from '@renderer/shell/ConfirmDialog';
import { submitBlocker } from './submitBlocker';

type SubmitReviewButtonsProps = {
  tabId: string;
  pr: PrInfo | null;
  drafts: Fetched<ReviewDrafts>;
  dot: Dot;
};

const BUTTONS = [
  { event: 'APPROVE', label: 'Approve…', confirm: 'Approve', asks: 'Approve', variant: 'primary' },
  {
    event: 'REQUEST_CHANGES',
    label: 'Request changes…',
    confirm: 'Request changes',
    asks: 'Request changes on',
    variant: undefined,
  },
] as const;

function confirmBody({ headSha, summary, comments }: ReviewDrafts): string {
  const count = `${String(comments.length)} ${comments.length === 1 ? 'comment' : 'comments'}`;
  return `Posts one review as you at ${headSha.slice(0, 7)} with ${count}. It never merges.\n\n${summary}`.trim();
}

export function SubmitReviewButtons({ tabId, pr, drafts, dot }: SubmitReviewButtonsProps) {
  const [pending, setPending] = useState<{ event: ReviewEvent; shown: string } | null>(null);
  const [posting, setPosting] = useState<ReviewEvent | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { data } = drafts;
  const shown = JSON.stringify(data);
  const asking =
    pending !== null && pending.shown === shown && submitBlocker({ dot, pr, drafts, event: pending.event }) === null
      ? (BUTTONS.find((b) => b.event === pending.event) ?? null)
      : null;
  if (pending !== null && asking === null) {
    setPending(null);
  }

  const submit = (event: ReviewEvent, confirmed: ReviewDrafts) => {
    setPending(null);
    setError(null);
    setPosting(event);
    window.maple.pr
      .submitReview(tabId, event, confirmed)
      .catch((err: unknown) => {
        setError(errorText(err));
      })
      .finally(() => {
        setPosting(null);
      });
  };

  return (
    <>
      {BUTTONS.map(({ event, label, variant }) => {
        const blocker =
          posting !== null && posting !== event ? 'Posting a review' : submitBlocker({ dot, pr, drafts, event });
        return (
          <Button
            key={event}
            label={label}
            variant={variant}
            onClick={() => {
              setPending({ event, shown });
            }}
            disabled={blocker !== null}
            reason={blocker}
            busy={posting === event}
            busyLabel="Posting…"
          />
        );
      })}
      {error !== null && (
        <Notice
          tone="danger"
          onDismiss={() => {
            setError(null);
          }}
        >
          {error}
        </Notice>
      )}
      {asking !== null && pr !== null && data !== null && (
        <ConfirmDialog
          title={`${asking.asks} ${prLabel(pr)}?`}
          body={confirmBody(data)}
          confirmLabel={asking.confirm}
          onConfirm={() => {
            submit(asking.event, data);
          }}
          onCancel={() => {
            setPending(null);
          }}
        />
      )}
    </>
  );
}
