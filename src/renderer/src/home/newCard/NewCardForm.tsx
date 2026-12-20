import styles from './NewCardForm.module.css';

export type NewCardDraft = { summary: string; note: string };

type Props = { draft: NewCardDraft; onChange: (draft: NewCardDraft) => void; onCancel: () => void };

export function NewCardForm({ draft, onChange, onCancel }: Props) {
  const onKeyDown = (e: { key: string }) => {
    if (e.key === 'Escape') {
      onCancel();
    }
  };
  return (
    <div className={styles.form}>
      <input
        aria-label="Card summary"
        placeholder="What should the card do?"
        value={draft.summary}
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
        onChange={(e) => {
          onChange({ ...draft, note: e.target.value });
        }}
        onKeyDown={onKeyDown}
      />
    </div>
  );
}
