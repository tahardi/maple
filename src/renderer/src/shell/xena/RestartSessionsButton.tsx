import { useState } from 'react';
import { Button } from '@renderer/shell/blocks/Button';
import { errorText } from '@shared/errors/errorText';

function plural(n: number, word: string): string {
  return `${String(n)} ${word}${n === 1 ? '' : 's'}`;
}

export function RestartSessionsButton() {
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<string | null>(null);
  const restart = () => {
    setBusy(true);
    window.maple.xena
      .restartSessions()
      .then(({ restarted, busy: left }) => {
        const rest =
          left === 0
            ? ''
            : ` ${plural(left, 'session')} still working or waiting on you; restart again once they finish.`;
        setSaid(`Restarted ${plural(restarted, 'session')}.${rest}`);
      })
      .catch((err: unknown) => {
        setSaid(`restarting sessions: ${errorText(err)}`);
      })
      .finally(() => {
        setBusy(false);
      });
  };
  return (
    <>
      <Button label="Restart idle sessions" busy={busy} busyLabel="Restarting sessions…" onClick={restart} />
      {said !== null && <span role="status">{said}</span>}
    </>
  );
}
