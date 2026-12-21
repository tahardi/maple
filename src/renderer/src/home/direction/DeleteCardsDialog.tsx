import type { Card } from '@shared/types/jira/card';
import { useState } from 'react';
import { Badge } from '@renderer/shell/blocks/Badge';
import { Button } from '@renderer/shell/blocks/Button';
import { Dialog } from '@renderer/shell/blocks/Dialog';
import styles from './DeleteCardsDialog.module.css';

type Props = {
  cards: readonly Card[];
  me: string | null;
  busy: boolean;
  onConfirm: (keys: readonly string[]) => void;
  onCancel: () => void;
};

function cautions({ status, assignee }: Card, me: string | null): string[] {
  const other = assignee !== null && assignee.accountId !== me ? [`Assigned to ${assignee.name}`] : [];
  return [...(status === 'To Do' ? [] : [status]), ...other];
}

export function DeleteCardsDialog({ cards, me, busy, onConfirm, onCancel }: Props) {
  const [kept, setKept] = useState<ReadonlySet<string>>(
    () => new Set(cards.filter((c) => cautions(c, me).length > 0).map((c) => c.key)),
  );
  const keys = cards.map((c) => c.key).filter((key) => !kept.has(key));
  const toggle = (key: string) => {
    const next = new Set(kept);
    if (!next.delete(key)) {
      next.add(key);
    }
    setKept(next);
  };

  return (
    <Dialog title="Delete cards?" onClose={onCancel} busy={busy}>
      <p>The planner says these cards no longer fit your direction. Deleting removes them from Jira for good.</p>
      <ul className={styles.list}>
        {cards.map((card) => (
          <li key={card.key}>
            <label className={styles.row}>
              <input
                type="checkbox"
                checked={!kept.has(card.key)}
                disabled={busy}
                onChange={() => {
                  toggle(card.key);
                }}
              />
              <span className={styles.key}>{card.key}</span>
              <span>{card.summary}</span>
              {cautions(card, me).map((text) => (
                <Badge key={text} tone="warning">
                  {text}
                </Badge>
              ))}
            </label>
          </li>
        ))}
      </ul>
      <div className={styles.buttons}>
        {busy ? (
          <Button label="Cancel" disabled reason="Wait for this to finish" />
        ) : (
          <button onClick={onCancel} data-autofocus>
            Cancel
          </button>
        )}
        <Button
          label={`Delete ${String(keys.length)} ${keys.length === 1 ? 'card' : 'cards'}`}
          variant="danger"
          onClick={() => {
            onConfirm(keys);
          }}
          disabled={keys.length === 0}
          reason={keys.length === 0 ? 'Tick at least one card to delete' : null}
          busy={busy}
          busyLabel="Deleting…"
        />
      </div>
    </Dialog>
  );
}
