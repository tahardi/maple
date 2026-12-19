import type { BetaMoves } from '@shared/types/app/betaMoves';
import { useEffect, useState } from 'react';
import { Button } from '@renderer/shell/blocks/Button';
import { Notice } from '@renderer/shell/blocks/Notice';
import { errorText } from '@shared/errors/errorText';

function commits(n: number, repo: string): string {
  return `${String(n)} ${repo} ${n === 1 ? 'commit' : 'commits'}`;
}

function sentence(b: BetaMoves): string {
  const parts = [
    ...(b.maple > 0 ? [commits(b.maple, 'Maple')] : []),
    ...(b.dotclaude > 0 ? [commits(b.dotclaude, 'dotclaude')] : []),
  ];
  return `Maple is ${parts.join(' and ')} behind main.`;
}

export function ReleaseBehindBar() {
  const [behind, setBehind] = useState<BetaMoves | null>(null);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [updating, setUpdating] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    let live = true;
    void window.maple.app.releaseBehind().then((b) => {
      if (live && b !== null) {
        setBehind((prev) => prev ?? b);
      }
    });
    const off = window.maple.app.onReleaseBehind(setBehind);
    return () => {
      live = false;
      off();
    };
  }, []);

  const total = behind === null ? 0 : behind.maple + behind.dotclaude;
  if (behind === null || total === 0 || (dismissedAt !== null && total <= dismissedAt)) {
    return null;
  }

  const update = () => {
    setUpdating(true);
    setError(null);
    window.maple.app.updateRelease().catch((err: unknown) => {
      setUpdating(false);
      setError(err);
    });
  };

  return (
    <>
      <Notice
        tone="info"
        onDismiss={() => {
          setDismissedAt(total);
        }}
      >
        {sentence(behind)}{' '}
        <Button
          label="Update and restart"
          variant="primary"
          busy={updating}
          busyLabel="Updating and restarting…"
          onClick={update}
        />
      </Notice>
      {error !== null && <Notice tone="danger">{errorText(error)}</Notice>}
    </>
  );
}
