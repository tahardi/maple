import type { BetaBehind } from '@shared/types/app/betaBehind';
import { useEffect, useState } from 'react';
import { Button } from '@renderer/shell/blocks/Button';
import { Notice } from '@renderer/shell/blocks/Notice';
import { errorText } from '@shared/errors/errorText';

type Merge = 'idle' | 'starting' | 'started';

function commits(n: number, repo: string): string {
  return `${String(n)} ${repo} ${n === 1 ? 'commit' : 'commits'}`;
}

function sentence(b: BetaBehind): string {
  const parts = [
    ...(b.maple > 0 ? [commits(b.maple, 'Maple')] : []),
    ...(b.dotclaude > 0 ? [commits(b.dotclaude, 'dotclaude')] : []),
  ];
  return `Vibemode is ${parts.join(' and ')} behind main.`;
}

export function BetaBehindBar() {
  const [behind, setBehind] = useState<BetaBehind | null>(null);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [merge, setMerge] = useState<Merge>('idle');
  const [error, setError] = useState<unknown>(null);

  const start = () => {
    setMerge('starting');
    setError(null);
    window.maple.app.mergeMain().then(
      () => {
        setMerge('started');
      },
      (err: unknown) => {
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
    const off = window.maple.app.onMergeMainRequested(start);
    return () => {
      live = false;
      offBehind();
      off();
    };
  }, []);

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
