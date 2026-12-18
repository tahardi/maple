import { useId, useState } from 'react';
import { Button } from '@renderer/shell/blocks/Button';
import styles from './BetaNameForm.module.css';

type Props = { busy: boolean; onStart: (text: string) => void; onCancel: () => void };

export function BetaNameForm({ busy, onStart, onCancel }: Props) {
  const [text, setText] = useState('');
  const labelId = useId();
  const trimmed = text.trim();
  return (
    <form
      className={styles.form}
      aria-labelledby={labelId}
      onSubmit={(e) => {
        e.preventDefault();
        if (trimmed !== '' && !busy) {
          onStart(trimmed);
        }
      }}
    >
      <p id={labelId}>Name the new session</p>
      <div className={styles.name}>
        <span>Beta:</span>
        <input
          aria-label="Session name"
          placeholder="Type a name first"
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
      </div>
      <div className={styles.actions}>
        <Button
          label="Start"
          type="submit"
          variant="primary"
          busy={busy}
          busyLabel="Starting…"
          disabled={trimmed === ''}
        />
        <Button label="Cancel" onClick={onCancel} />
      </div>
    </form>
  );
}
