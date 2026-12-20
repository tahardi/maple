import { useId, useState } from 'react';
import { Button } from '@renderer/shell/blocks/Button';
import styles from './SessionNameForm.module.css';

type Props = { prefix: string | null; busy: boolean; onStart: (text: string) => void; onCancel: () => void };

export function SessionNameForm({ prefix, busy, onStart, onCancel }: Props) {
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
        {prefix !== null && <span>{prefix}</span>}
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
        <Button label="Cancel" onClick={onCancel} />
        <Button
          label="Start"
          type="submit"
          variant="primary"
          busy={busy}
          busyLabel="Starting…"
          disabled={trimmed === ''}
          reason={trimmed === '' ? 'Give it a name' : null}
        />
      </div>
    </form>
  );
}
