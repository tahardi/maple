import type { BetaBehind } from '@shared/types/app/betaBehind';
import type { BetaMoves } from '@shared/types/app/betaMoves';
import type { BetaPhase } from '@shared/types/app/betaPhase';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '@renderer/shell/blocks/Button';
import { Notice } from '@renderer/shell/blocks/Notice';
import { useMaple } from '@renderer/store';
import { errorText } from '@shared/errors/errorText';
import { commitCounts } from './commitCounts';

const total = (c: BetaMoves | BetaBehind | null): number => (c === null ? 0 : c.maple + c.dotclaude);

export function VibemodeBar() {
  const [phase, setPhase] = useState<BetaPhase | null>(null);
  const [moves, setMoves] = useState<BetaMoves | null>(null);
  const [behind, setBehind] = useState<BetaBehind | null>(null);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [mergingDismissed, setMergingDismissed] = useState(false);
  const [starting, setStarting] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const phaseRef = useRef<BetaPhase>('idle');
  const startingRef = useRef(false);
  const mergingDismissedRef = useRef(false);
  const mergeRequests = useMaple((s) => s.mergeMainRequests);
  const seenRequests = useRef(mergeRequests);

  const dismissMerging = (dismissed: boolean) => {
    mergingDismissedRef.current = dismissed;
    setMergingDismissed(dismissed);
  };

  const startMerge = () => {
    const running = phaseRef.current === 'merging' && !mergingDismissedRef.current;
    if (phaseRef.current === 'restarting' || running || startingRef.current) {
      return;
    }
    startingRef.current = true;
    setStarting(true);
    setError(null);
    window.maple.app
      .mergeMain()
      .catch((err: unknown) => {
        setError(err);
      })
      .finally(() => {
        startingRef.current = false;
        setStarting(false);
      });
  };

  useEffect(() => {
    let live = true;
    const takePhase = (p: BetaPhase) => {
      phaseRef.current = p;
      setPhase(p);
      dismissMerging(false);
    };
    void window.maple.app.betaPhase().then((p) => {
      if (live && phaseRef.current === 'idle' && p !== 'idle') {
        takePhase(p);
      }
    });
    void window.maple.app.betaMoves().then((m) => {
      if (live && m !== null) {
        setMoves((prev) => prev ?? m);
      }
    });
    void window.maple.app.betaBehind().then((b) => {
      if (live && b !== null) {
        setBehind((prev) => prev ?? b);
      }
    });
    const offs = [
      window.maple.app.onBetaPhase(takePhase),
      window.maple.app.onBetaMoves(setMoves),
      window.maple.app.onBetaBehind(setBehind),
      window.maple.app.onBetaRestartFailed((text) => {
        setRestarting(false);
        setError(text);
      }),
    ];
    return () => {
      live = false;
      offs.forEach((off) => {
        off();
      });
    };
  }, []);

  useEffect(() => {
    if (mergeRequests !== seenRequests.current) {
      seenRequests.current = mergeRequests;
      startMerge();
    }
  }, [mergeRequests]);

  const isRestarting = phase === 'restarting' || restarting;
  const isMerging = phase === 'merging' && !mergingDismissed;
  const blocked = isMerging ? 'merging' : isRestarting ? 'restarting' : 'ready';
  const mergeMainStatus = starting ? 'starting' : blocked;

  useEffect(() => {
    useMaple.setState({ mergeMainStatus });
  }, [mergeMainStatus]);

  const restart = () => {
    setRestarting(true);
    setError(null);
    window.maple.app.restartIntoBeta().catch((err: unknown) => {
      setRestarting(false);
      setError(err);
    });
  };

  const behindTotal = total(behind);
  const restartButton = (busy: boolean) => (
    <Button
      label="Restart into Vibemode"
      variant="primary"
      busy={busy}
      busyLabel="Restarting into Vibemode…"
      onClick={restart}
    />
  );

  let banner: ReactNode = null;
  if (isMerging) {
    banner = (
      <Notice
        tone="info"
        onDismiss={() => {
          dismissMerging(true);
        }}
      >
        Merging main into Vibemode. Maple restarts when it finishes.
      </Notice>
    );
  } else if (isRestarting) {
    banner = <Notice tone="info">Maple is restarting into Vibemode. {restartButton(true)}</Notice>;
  } else if (moves !== null && total(moves) > 0) {
    banner = (
      <Notice tone="info">
        Vibemode has {commitCounts(moves, 'new')}. {restartButton(false)}
      </Notice>
    );
  } else if (behind !== null && behindTotal > 0 && (dismissedAt === null || behindTotal > dismissedAt)) {
    banner = (
      <Notice
        tone="warning"
        onDismiss={() => {
          setDismissedAt(behindTotal);
        }}
      >
        Vibemode is {commitCounts(behind)} behind main.{' '}
        <Button label="Merge main" variant="primary" busy={starting} busyLabel="Starting merge…" onClick={startMerge} />
      </Notice>
    );
  }

  return (
    <>
      {banner}
      {error !== null && <Notice tone="danger">{errorText(error)}</Notice>}
    </>
  );
}
