import type { Card } from '@shared/types/jira/card';
import { useState } from 'react';
import { EpicLozenge } from './EpicLozenge';
import { Badge } from '@renderer/shell/blocks/Badge';
import { Button } from '@renderer/shell/blocks/Button';
import { Notice } from '@renderer/shell/blocks/Notice';
import { usePrBadge } from '@renderer/home/prBadge/usePrBadge';
import { QueueControls } from '@renderer/home/startQueue/QueueControls';
import { DOT_LABELS } from '@shared/status/dots';
import { useMaple } from '@renderer/store';
import tabStyles from '@renderer/shell/tabs/TabBar.module.css';
import styles from './CardTile.module.css';

type Props = {
  card: Card;
  selected: boolean;
  onSelect: (key: string) => void;
  onToggle: ((key: string) => void) | null;
  onStart: ((key: string) => void) | null;
  starting: boolean;
  queued: readonly string[];
};

export function CardTile({ card, selected, onSelect, onToggle, onStart, starting, queued }: Props) {
  const tabId = useMaple((s) => s.tabs.find((t) => t.kind === 'card' && t.cardKey === card.key)?.id ?? null);
  const dot = useMaple((s) => (tabId !== null && Object.hasOwn(s.statuses, tabId) ? s.statuses[tabId].dot : null));
  const pr = usePrBadge(card.status === 'In Review' ? tabId : null);
  const place = queued.indexOf(card.key);
  const [queueError, setQueueError] = useState<string | null>(null);
  const blockers = card.blockedBy.filter((b) => b.status !== 'Done').map((b) => b.key);

  const tile = (
    <button
      className={styles.tile}
      data-key={card.key}
      data-blocked={blockers.length > 0 ? 'true' : undefined}
      data-highlighted={selected ? 'true' : undefined}
      onClick={() => {
        onSelect(card.key);
      }}
    >
      <span className={styles.key}>
        {dot !== null && <span role="img" className={tabStyles.dot} data-dot={dot} aria-label={DOT_LABELS[dot]} />}
        {card.key}
      </span>
      <span>{card.summary}</span>
      <span className={styles.meta}>
        {card.epic && <EpicLozenge epic={card.epic} />}
        {card.points !== null && <span>{`${String(card.points)} pts`}</span>}
        <span>{card.assignee?.name ?? 'Unassigned'}</span>
        {pr && <Badge tone={pr.tone}>{pr.text}</Badge>}
        {card.labels.map((label) => (
          <Badge key={label}>{label}</Badge>
        ))}
      </span>
      {blockers.length > 0 && <span className={styles.blocked}>{`⛔ Blocked by ${blockers.join(', ')}`}</span>}
    </button>
  );

  if (onToggle === null && onStart === null && place < 0) {
    return tile;
  }
  if (place >= 0) {
    return (
      <>
        <div className={styles.selectable} data-queued="true">
          {tile}
          <span className={styles.queue}>
            <span className={styles.queueControls}>
              <QueueControls cardKey={card.key} index={place} count={queued.length} onError={setQueueError} />
            </span>
            <Badge tone="info">{`Queued #${String(place + 1)}`}</Badge>
          </span>
        </div>
        {queueError !== null && <Notice tone="danger">{queueError}</Notice>}
      </>
    );
  }
  return (
    <div className={styles.selectable}>
      {onToggle && (
        <input
          type="checkbox"
          className={styles.check}
          aria-label={`Select ${card.key}`}
          checked={selected}
          onChange={() => {
            onToggle(card.key);
          }}
        />
      )}
      {tile}
      {onStart && (
        <span className={styles.start}>
          <Button
            label="Start"
            ariaLabel={`Start ${card.key}`}
            variant="primary"
            onClick={() => {
              onStart(card.key);
            }}
            busy={starting}
            busyLabel="Starting…"
          />
        </span>
      )}
    </div>
  );
}
