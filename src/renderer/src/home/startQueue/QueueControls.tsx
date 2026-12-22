import { useState } from 'react';
import { Button } from '@renderer/shell/blocks/Button';

type Action = 'up' | 'down' | 'remove';

export function QueueControls({ cardKey, index, count }: { cardKey: string; index: number; count: number }) {
  const [busy, setBusy] = useState<Action | null>(null);
  const run = (action: Action, call: () => Promise<void>) => {
    setBusy(action);
    void call().finally(() => {
      setBusy(null);
    });
  };
  return (
    <>
      <Button
        label="↑"
        ariaLabel={`Move ${cardKey} up`}
        variant="ghost"
        disabled={index === 0 || busy !== null}
        busy={busy === 'up'}
        busyLabel="…"
        onClick={() => {
          run('up', () => window.maple.tabs.moveQueued(cardKey, index - 1));
        }}
      />
      <Button
        label="↓"
        ariaLabel={`Move ${cardKey} down`}
        variant="ghost"
        disabled={index === count - 1 || busy !== null}
        busy={busy === 'down'}
        busyLabel="…"
        onClick={() => {
          run('down', () => window.maple.tabs.moveQueued(cardKey, index + 1));
        }}
      />
      <Button
        label="×"
        ariaLabel={`Remove ${cardKey} from the queue`}
        variant="ghost"
        disabled={busy !== null}
        busy={busy === 'remove'}
        busyLabel="…"
        onClick={() => {
          run('remove', () => window.maple.tabs.unqueue(cardKey));
        }}
      />
    </>
  );
}
