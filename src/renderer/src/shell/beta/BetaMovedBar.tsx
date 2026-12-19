import type { BetaMoves } from '@shared/types/app/betaMoves';
import { useEffect, useState } from 'react';
import { Button } from '@renderer/shell/blocks/Button';
import { Notice } from '@renderer/shell/blocks/Notice';
import { errorText } from '@shared/errors/errorText';

function commits(n: number, repo: string): string {
  return `${String(n)} new ${repo} ${n === 1 ? 'commit' : 'commits'}`;
}

function sentence(m: BetaMoves): string {
  const parts = [
    ...(m.maple > 0 ? [commits(m.maple, 'Maple')] : []),
    ...(m.dotclaude > 0 ? [commits(m.dotclaude, 'dotclaude')] : []),
  ];
  return `Vibemode has ${parts.join(' and ')}.`;
}

export function BetaMovedBar() {
  const [moves, setMoves] = useState<BetaMoves | null>(null);
  const [restarting, setRestarting] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    let live = true;
    void window.maple.app.betaMoves().then((m) => {
      if (live && m !== null) {
        setMoves((prev) => prev ?? m);
      }
    });
    const off = window.maple.app.onBetaMoves(setMoves);
    return () => {
      live = false;
      off();
    };
  }, []);

  if (moves === null || moves.maple + moves.dotclaude === 0) {
    return null;
  }

  const restart = () => {
    setRestarting(true);
    setError(null);
    window.maple.app.restartIntoBeta().catch((err: unknown) => {
      setRestarting(false);
      setError(err);
    });
  };

  return (
    <>
      <Notice tone="info">
        {sentence(moves)}{' '}
        <Button
          label="Restart into Vibemode"
          variant="primary"
          busy={restarting}
          busyLabel="Restarting into Vibemode…"
          onClick={restart}
        />
      </Notice>
      {error !== null && <Notice tone="danger">{errorText(error)}</Notice>}
    </>
  );
}
