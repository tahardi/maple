import { directionPrompt } from '@shared/prompts/directionPrompt';
import { refinePrompt } from '@shared/prompts/refinePrompt';
import type { Card } from '@shared/types/jira/card';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ClaudePane } from '../claude/ClaudePane';
import { Button } from '@renderer/shell/blocks/Button';
import { Notice } from '@renderer/shell/blocks/Notice';
import { NewCardForm, type NewCardDraft } from '@renderer/home/newCard/NewCardForm';
import styles from './PlannerPane.module.css';

const WAIT = 'Wait for the current action';

type Props = {
  projectKey: string;
  cards: readonly Card[];
  direction: string;
  onPlan: (direction: string) => void;
  rework: readonly string[];
  drop: readonly string[];
  onDelete: () => void;
  onNewCard: (draft: NewCardDraft) => Promise<string | null>;
  onRefine: () => void;
  refinedCount: number;
  onAddRefined: () => void;
  testCount: number;
  onCloseTests: () => void;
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
  busy: 'start' | 'accept' | 'acceptAndStart' | 'add' | 'addRefined' | null;
  width: number;
};

export function PlannerPane({
  projectKey,
  cards,
  direction,
  onPlan,
  rework,
  drop,
  onDelete,
  onNewCard,
  onRefine,
  refinedCount,
  onAddRefined,
  testCount,
  onCloseTests,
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
  const [draft, setDraft] = useState(direction);
  const [box, setBox] = useState<'plan' | 'card' | null>(null);
  const [card, setCard] = useState<NewCardDraft>({ summary: '', note: '' });
  const [creating, setCreating] = useState(false);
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

  const plan = () => {
    if (tabId === null) {
      return;
    }
    setAnswered(false);
    seenBatches.current.clear();
    onBatch([]);
    onPlan(draft);
    setBox(null);
    window.maple.session.sendPrompt(tabId, directionPrompt(projectKey, draft, cards));
  };

  const addSpoken = useCallback(
    (text: string) => {
      const add = (now: string) => (now.trim() === '' ? text : `${now.trimEnd()} ${text}`);
      if (box === 'card') {
        setCard((now) => ({ ...now, note: add(now.note) }));
      } else {
        setDraft(add);
      }
    },
    [box],
  );

  const create = async () => {
    setCreating(true);
    try {
      const key = await onNewCard(card);
      if (key !== null && tabId !== null) {
        setBox(null);
        setCard({ summary: '', note: '' });
        window.maple.session.sendPrompt(tabId, refinePrompt(projectKey, [key], draft));
      }
    } finally {
      setCreating(false);
    }
  };

  const refine = () => {
    if (tabId === null) {
      return;
    }
    onRefine();
    window.maple.session.sendPrompt(tabId, refinePrompt(projectKey, rework, draft));
  };
  const close = () => {
    setBox(null);
  };

  const running = busy !== null;
  const nothingToStart = answered && selected.length === 0 && toAccept.length === 0;
  const hasDraft = draft.trim() !== '';
  const nothingToRefine = refineCount === 0 && rework.length === 0;
  const opening = tabId === null ? 'Planner is opening' : null;

  const bar = (
    <>
      <div role="group" aria-label="Plan" className={styles.group}>
        {box === null && (
          <>
            <Button
              label="Plan"
              onClick={() => {
                setBox('plan');
              }}
              disabled={tabId === null}
              reason={opening}
            />
            <Button
              label="New card"
              onClick={() => {
                setBox('card');
              }}
              disabled={tabId === null}
              reason={opening}
            />
          </>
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
        {testCount > 0 && <button onClick={onCloseTests}>{`Move ${String(testCount)} test cards to Done…`}</button>}
      </div>
      <div role="group" aria-label="Batch" className={styles.group}>
        <Button
          label={`Select ready (${String(readyCount)})`}
          onClick={onSelectReady}
          disabled={readyCount === 0 || running}
          reason={readyCount === 0 ? 'No cards are ready' : running ? WAIT : null}
        />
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
        {refinedCount > 0 && (
          <Button
            label={`Add ${String(refinedCount)} refined to sprint`}
            onClick={onAddRefined}
            disabled={running}
            busy={busy === 'addRefined'}
            busyLabel="Adding…"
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
          <Button label="Clear" onClick={onClear} disabled={running} reason={running ? WAIT : null} />
        )}
        {toAccept.length > 0 && (
          <>
            <Button
              label={`Add ${String(toAccept.length)} to sprint…`}
              onClick={onAccept}
              disabled={running}
              busy={busy === 'accept'}
              busyLabel="Adding…"
            />
            <Button
              label={`Add ${String(toAccept.length)} and start…`}
              variant="primary"
              onClick={onAcceptAndStart}
              disabled={running}
              busy={busy === 'acceptAndStart'}
              busyLabel="Starting…"
            />
          </>
        )}
      </div>
      {box === 'card' && <NewCardForm draft={card} onChange={setCard} onCancel={close} />}
      {box === 'card' && (
        <div className={styles.formButtons}>
          <button onClick={close} disabled={creating}>
            Cancel
          </button>
          <Button
            label="Create card"
            variant="primary"
            onClick={() => {
              void create();
            }}
            disabled={tabId === null || card.summary.trim() === ''}
            reason={card.summary.trim() === '' ? 'Give the card a summary' : null}
            busy={creating}
            busyLabel="Creating…"
          />
        </div>
      )}
      {box === 'plan' && (
        <div className={styles.direction}>
          <textarea
            aria-label="Direction"
            placeholder="Where is this project heading next? Type or dictate."
            rows={3}
            value={draft}
            autoFocus
            onChange={(e) => {
              setDraft(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                close();
              }
            }}
          />
        </div>
      )}
      {box === 'plan' && (
        <div className={styles.formButtons}>
          <button onClick={close}>Cancel</button>
          <Button
            label={hasDraft ? 'Send plan' : 'Plan'}
            variant="primary"
            onClick={plan}
            disabled={tabId === null || !hasDraft}
            reason={hasDraft ? null : 'Write or dictate where the project is heading'}
          />
        </div>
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
      {tabId === null ? (
        <div className={styles.bar}>{bar}</div>
      ) : (
        <ClaudePane tabId={tabId} actions={[]} bar={bar} dictateInto={box === null ? null : addSpoken} />
      )}
    </div>
  );
}
