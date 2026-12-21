import { refinePrompt } from '@shared/prompts/refinePrompt';
import { DIRECTION_LIMIT } from '@shared/prompts/directionLimit';
import { directionPrompt } from '@shared/prompts/directionPrompt';
import type { Card } from '@shared/types/jira/card';
import { useEffect, useRef, useState } from 'react';
import { ClaudePane } from '../claude/ClaudePane';
import { Button } from '@renderer/shell/blocks/Button';
import { Notice } from '@renderer/shell/blocks/Notice';
import styles from './PlannerPane.module.css';

type Props = {
  projectKey: string;
  cards: readonly Card[];
  direction: string;
  planBlocked: string | null;
  onPlan: (direction: string) => string;
  rework: readonly string[];
  drop: readonly string[];
  onDelete: () => void;
  onBatch: (keys: string[]) => void;
  selected: readonly string[];
  readyCount: number;
  refineCount: number;
  onSelectReady: () => void;
  onStart: () => void;
  onClear: () => void;
  adding: readonly string[];
  onAdd: () => void;
  toAccept: readonly string[];
  onAccept: () => void;
  onAcceptAndStart: () => void;
  failure: string | null;
  busy: 'start' | 'accept' | 'acceptAndStart' | 'add' | null;
  width: number;
};

export function PlannerPane({
  projectKey,
  cards,
  direction,
  planBlocked,
  onPlan,
  rework,
  drop,
  onDelete,
  onBatch,
  selected,
  readyCount,
  refineCount,
  onSelectReady,
  onStart,
  onClear,
  adding,
  onAdd,
  toAccept,
  onAccept,
  onAcceptAndStart,
  failure,
  busy,
  width,
}: Props) {
  const [tabId, setTabId] = useState<string | null>(null);
  const [answered, setAnswered] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [saved, setSaved] = useState(direction);
  const [box, setBox] = useState<'plan' | null>(null);
  const seenBatches = useRef(new Set<string>());

  useEffect(() => {
    let disposed = false;
    void window.maple.tabs.openPlanner(projectKey).then((tab) => {
      if (!disposed) {
        setTabId(tab.id);
      }
    });
    return () => {
      disposed = true;
    };
  }, [projectKey]);

  useEffect(
    () =>
      window.maple.session.onBatch(projectKey, (keys) => {
        const batch = keys.join(',');
        if (seenBatches.current.has(batch)) {
          return;
        }
        seenBatches.current.add(batch);
        setAnswered(true);
        onBatch(keys);
      }),
    [projectKey, onBatch],
  );

  if (saved !== direction) {
    setSaved(direction);
    setSent(null);
  }
  const goal = sent ?? direction;
  const text = draft ?? goal;

  const plan = () => {
    if (tabId === null) {
      return;
    }
    setAnswered(false);
    seenBatches.current.clear();
    onBatch([]);
    const id = onPlan(text);
    setSent(text);
    setDraft(null);
    setBox(null);
    window.maple.session.sendPrompt(tabId, directionPrompt(projectKey, text, cards, id));
  };

  const refine = () => {
    if (tabId === null) {
      return;
    }
    window.maple.session.sendPrompt(tabId, refinePrompt(projectKey, rework, goal));
  };

  const running = busy !== null;
  const nothingToStart = answered && selected.length === 0 && toAccept.length === 0;

  const close = () => {
    setBox(null);
  };
  const hasText = text.trim() !== '';
  const nothingToRefine = refineCount === 0 && rework.length === 0;
  const opening = tabId === null ? 'Planner is opening' : null;

  const bar = (
    <>
      <div role="group" aria-label="Plan" className={styles.group}>
        {box === null && (
          <Button
            label="Plan"
            onClick={() => {
              setBox('plan');
            }}
            disabled={tabId === null || planBlocked !== null}
            reason={opening ?? planBlocked}
          />
        )}
        <Button
          label="Refine"
          onClick={refine}
          disabled={tabId === null || nothingToRefine}
          reason={nothingToRefine ? 'Nothing to refine' : opening}
        />
        {drop.length > 0 && (
          <Button label={`Delete ${String(drop.length)} dropped…`} variant="danger" onClick={onDelete} />
        )}
      </div>
      <div role="group" aria-label="Batch" className={styles.group}>
        <button onClick={onSelectReady} disabled={readyCount === 0 || running}>
          {`Select ready (${String(readyCount)})`}
        </button>
        {selected.length > 0 && (
          <Button
            label={`Start ${String(selected.length)} selected`}
            variant="primary"
            onClick={onStart}
            disabled={running}
            busy={busy === 'start'}
            busyLabel="Starting…"
          />
        )}
        {adding.length > 0 && (
          <Button
            label={`Add ${String(adding.length)} to sprint`}
            onClick={onAdd}
            disabled={running}
            busy={busy === 'add'}
            busyLabel="Adding…"
          />
        )}
        {(selected.length > 0 || adding.length > 0) && (
          <button onClick={onClear} disabled={running}>
            Clear
          </button>
        )}
        {toAccept.length > 0 && (
          <>
            <Button
              label={`Accept ${String(toAccept.length)}`}
              onClick={onAccept}
              disabled={running}
              busy={busy === 'accept'}
              busyLabel="Moving…"
            />
            <Button
              label={`Accept ${String(toAccept.length)} and start all`}
              variant="primary"
              onClick={onAcceptAndStart}
              disabled={running}
              busy={busy === 'acceptAndStart'}
              busyLabel="Starting…"
            />
          </>
        )}
      </div>
      {box === 'plan' && (
        <>
          <div className={styles.direction}>
            <textarea
              aria-label="Direction"
              placeholder="Where is this project heading next?"
              rows={3}
              value={text}
              maxLength={DIRECTION_LIMIT}
              autoFocus
              onChange={(e) => {
                setDraft(e.target.value);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault();
                  close();
                }
              }}
            />
          </div>
          <div className={styles.formButtons}>
            <button onClick={close}>Cancel</button>
            <Button
              label={hasText ? 'Send plan' : 'Plan'}
              variant="primary"
              onClick={plan}
              disabled={!hasText || planBlocked !== null}
              reason={hasText ? planBlocked : 'Write or dictate where the project is heading'}
            />
          </div>
        </>
      )}
      {(nothingToStart || failure !== null) && (
        <div className={styles.status}>
          {nothingToStart && <span className={styles.nothing}>Nothing to start right now</span>}
          {failure !== null && <Notice tone="danger">{failure}</Notice>}
        </div>
      )}
    </>
  );

  return (
    <div className={styles.planner} style={{ width: `${String(width)}%` }} data-testid="planner">
      {tabId === null ? <div className={styles.bar}>{bar}</div> : <ClaudePane tabId={tabId} actions={[]} bar={bar} />}
    </div>
  );
}
