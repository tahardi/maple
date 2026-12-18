import { useId, useState } from 'react';
import { Button } from '@renderer/shell/blocks/Button';

type Props = { busy: boolean; onStart: (text: string) => void; onCancel: () => void };

export function BetaNameForm({ busy, onStart, onCancel }: Props) {
  const [text, setText] = useState('');
  const labelId = useId();
  const trimmed = text.trim();
  return (
    <form
      aria-labelledby={labelId}
      onSubmit={(e) => {
        e.preventDefault();
        if (trimmed !== '' && !busy) {
          onStart(trimmed);
        }
      }}
    >
      <p id={labelId}>Name the new session</p>
      <span>Beta:</span>{' '}
      <input
        aria-label="Session name"
        maxLength={60}
        autoFocus
        data-autofocus
        readOnly={busy}
        value={text}
        onChange={(e) => {
          setText(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault();
            onCancel();
          }
        }}
      />
      <Button
        label="Start"
        type="submit"
        variant="primary"
        busy={busy}
        busyLabel="Starting…"
        disabled={trimmed === ''}
        reason={trimmed === '' ? 'Type a name first' : null}
      />
      <Button label="Cancel" onClick={onCancel} />
    </form>
  );
}
