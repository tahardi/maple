import type { BetaBehind } from '@shared/types/app/betaBehind';
import { useEffect, useRef, useState } from 'react';
import { Button } from '@renderer/shell/blocks/Button';
import { Notice } from '@renderer/shell/blocks/Notice';
import { errorText } from '@shared/errors/errorText';
import { useMaple } from '@renderer/store';
import { commitCounts } from './commitCounts';

type Merge = 'idle' | 'starting' | 'started';

function sentence(b: BetaBehind): string {
  return `Vibemode is ${commitCounts(b)} behind main.`;
}

export function BetaBehindBar() {
  const [behind, setBehind] = useState<BetaBehind | null>(null);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [merge, setMerge] = useState<Merge>('idle');
  const [error, setError] = useState<unknown>(null);
  const merging = useRef(false);
  const requests = useMaple((s) => s.mergeMainRequests);
  const seenRequests = useRef(requests);

  const start = () => {
    if (merging.current) {
      return;
    }
    merging.current = true;
    setMerge('starting');
    setError(null);
    window.maple.app.mergeMain().then(
      () => {
        setMerge('started');
      },
      (err: unknown) => {
        merging.current = false;
        setMerge('idle');
        setError(err);
      },
    );
  };

  useEffect(() => {
    let live = true;
    void window.maple.app.betaBehind().then((b) => {
      if (live && b !== null) {
        setBehind((prev) => prev ?? b);
      }
    });
    const offBehind = window.maple.app.onBetaBehind(setBehind);
    return () => {
      live = false;
      offBehind();
    };
  }, []);

  useEffect(() => {
    if (requests !== seenRequests.current) {
      seenRequests.current = requests;
      start();
    }
  }, [requests]);

  const total = behind === null ? 0 : behind.maple + behind.dotclaude;
  const showBar = merge !== 'started' && behind !== null && total > 0 && (dismissedAt === null || total > dismissedAt);

  return (
    <>
      {showBar && (
        <Notice
          tone="warning"
          onDismiss={() => {
            setDismissedAt(total);
          }}
        >
          {sentence(behind)}{' '}
          <Button
            label="Merge main"
            variant="primary"
            busy={merge === 'starting'}
            busyLabel="Starting merge…"
            onClick={start}
          />
        </Notice>
      )}
      {merge === 'started' && (
        <Notice
          tone="info"
          onDismiss={() => {
            setMerge('idle');
            setDismissedAt(total);
          }}
        >
          A Vibemode session is merging main into Vibemode. Maple restarts into Vibemode when it finishes.
        </Notice>
      )}
      {error !== null && <Notice tone="danger">{errorText(error)}</Notice>}
    </>
  );
}
