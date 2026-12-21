import { useState } from 'react';
import { Button } from '@renderer/shell/blocks/Button';
import { Notice } from '@renderer/shell/blocks/Notice';
import { useMaple } from '@renderer/store';
import { errorText } from '@shared/errors/errorText';
import type { RestartedSessions } from '@shared/types/xena/restartedSessions';

function plural(n: number, word: string): string {
  return `${String(n)} ${word}${n === 1 ? '' : 's'}`;
}

function restartedText({ restarted, busy, failed }: RestartedSessions): string {
  const left =
    busy === 0 ? '' : ` ${plural(busy, 'session')} still working or waiting on you; restart again once they finish.`;
  const broken = failed === 0 ? '' : ` ${plural(failed, 'session')} could not restart; see main.log.`;
  return `Restarted ${plural(restarted, 'session')}.${left}${broken}`;
}

export function RestartSessionsButton() {
  const vmBusy = useMaple((s) => s.xenaRunning !== null);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState<{ text: string; failed: boolean } | null>(null);

  const restart = async () => {
    setBusy(true);
    setSaid(null);
    try {
      setSaid({ text: restartedText(await window.maple.xena.restartSessions()), failed: false });
    } catch (err) {
      setSaid({ text: `restarting sessions: ${errorText(err)}`, failed: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button
        label="Restart idle sessions"
        busy={busy}
        busyLabel="Restarting sessions…"
        disabled={vmBusy}
        reason={vmBusy ? 'Wait for the VM command to finish' : null}
        onClick={() => {
          void restart();
        }}
      />
      {said !== null && (
        <Notice
          tone={said.failed ? 'danger' : 'info'}
          onDismiss={() => {
            setSaid(null);
          }}
        >
          {said.text}
        </Notice>
      )}
    </>
  );
}
