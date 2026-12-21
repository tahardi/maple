import type { KeyboardEvent } from 'react';
import { NEW_CARD_LIMITS } from '@shared/jira/newCardLimits';
import styles from './NewCardForm.module.css';

export type NewCardDraft = { summary: string; note: string };

type Props = {
  draft: NewCardDraft;
  busy: boolean;
  onChange: (draft: NewCardDraft) => void;
  onCancel: () => void;
};

export function NewCardForm({ draft, busy, onChange, onCancel }: Props) {
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !busy) {
      e.preventDefault();
      onCancel();
    }
  };

  return (
    <div className={styles.form}>
      <input
        aria-label="Card summary"
        placeholder="What should the card do?"
        value={draft.summary}
        maxLength={NEW_CARD_LIMITS.summary}
        readOnly={busy}
        autoFocus
        onChange={(e) => {
          onChange({ ...draft, summary: e.target.value });
        }}
        onKeyDown={onKeyDown}
      />
      <textarea
        aria-label="Card note"
        placeholder="Anything refine should know. Type or dictate."
        rows={3}
        value={draft.note}
        maxLength={NEW_CARD_LIMITS.note}
        readOnly={busy}
        onChange={(e) => {
          onChange({ ...draft, note: e.target.value });
        }}
        onKeyDown={onKeyDown}
      />
    </div>
  );
}
