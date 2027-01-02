import type { Card } from '@shared/types/jira/card';
import { EpicLozenge } from '@renderer/home/EpicLozenge';
import { Badge } from '@renderer/shell/blocks/Badge';
import styles from './CardRow.module.css';

type Props = {
  card: Card;
  highlighted: boolean;
  queuedPlace: number | null;
  picked: boolean;
  onSelect: (key: string) => void;
  onToggle?: (key: string) => void;
};

export function CardRow({ card, highlighted, queuedPlace, picked, onSelect, onToggle }: Props) {
  return (
    <li className={styles.row} data-highlighted={highlighted ? 'true' : undefined}>
      {onToggle && (
        <input
          type="checkbox"
          aria-label={`Select ${card.key}`}
          checked={picked}
          onChange={() => {
            onToggle(card.key);
          }}
        />
      )}
      <button
        className={styles.button}
        onClick={() => {
          onSelect(card.key);
        }}
      >
        <span className={styles.key}>{card.key}</span>
        <span className={styles.summary}>{card.summary}</span>
        <span className={styles.meta}>
          {queuedPlace !== null && <Badge tone="info">{`Queued #${String(queuedPlace)}`}</Badge>}
          {card.labels.map((label) => (
            <Badge key={label}>{label}</Badge>
          ))}
          {card.epic && <EpicLozenge epic={card.epic} />}
          <Badge tone={card.status === 'Done' ? 'success' : card.status === 'To Do' ? 'neutral' : 'info'}>
            {card.status}
          </Badge>
          {card.points !== null && <span className={styles.points}>{`${String(card.points)} pts`}</span>}
        </span>
      </button>
    </li>
  );
}
