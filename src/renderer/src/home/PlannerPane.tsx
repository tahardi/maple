import { refinePrompt } from '@shared/prompts/refinePrompt';
import { DIRECTION_LIMIT } from '@shared/prompts/directionLimit';
import { directionPrompt } from '@shared/prompts/directionPrompt';
import type { Card } from '@shared/types/jira/card';
import { useEffect, useRef, useState } from 'react';
import { ClaudePane } from '../claude/ClaudePane';
import { Button } from '@renderer/shell/blocks/Button';
import { Notice } from '@renderer/shell/blocks/Notice';
import { NEW_CARD_LIMITS } from '@shared/jira/newCardLimits';
import { NewCardForm, type NewCardDraft } from '@renderer/home/newCard/NewCardForm';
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

const WAIT = 'Wait for the current action';
const NO_CARD: NewCardDraft = { summary: '', note: '' };

function addWords(now: string, words: string, limit: number): string {
  return (now.trim() === '' ? words : `${now.trimEnd()} ${words}`).slice(0, limit);
}

export function PlannerPane({
  projectKey,
  cards,
  direction,
  planBlocked,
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
  const [draft, setDraft] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const [saved, setSaved] = useState(direction);
  const [box, setBox] = useState<'plan' | 'card' | null>(null);
  const [newCard, setNewCard] = useState(NO_CARD);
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
    onRefine();
    window.maple.session.sendPrompt(tabId, refinePrompt(projectKey, rework, goal));
  };

  const create = async () => {
    if (tabId === null) {
      return;
    }
    setCreating(true);
    const key = await onNewCard(newCard);
    setCreating(false);
    if (key !== null) {
      setBox(null);
      setNewCard(NO_CARD);
      window.maple.session.sendPrompt(tabId, refinePrompt(projectKey, [key], goal));
    }
  };

  const addSpoken = (words: string) => {
    if (box === 'card') {
      setNewCard((now) => ({ ...now, note: addWords(now.note, words, NEW_CARD_LIMITS.note) }));
    } else {
      setDraft((now) => addWords(now ?? goal, words, DIRECTION_LIMIT));
    }
  };

  const running = busy !== null;
  const nothingToStart = answered && selected.length === 0 && toAccept.length === 0;

  const close = () => {
    setBox(null);
  };
  const hasText = text.trim() !== '';
  const hasSummary = newCard.summary.trim() !== '';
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
              disabled={tabId === null || planBlocked !== null}
              reason={opening ?? planBlocked}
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
        {testCount > 0 && (
          <Button
            label={`Move ${String(testCount)} ${testCount === 1 ? 'test card' : 'test cards'} to Done…`}
            onClick={onCloseTests}
          />
        )}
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
            reason={running && busy !== 'start' ? WAIT : null}
            busy={busy === 'start'}
            busyLabel="Starting…"
          />
        )}
        {refinedCount > 0 && (
          <Button
            label={`Add ${String(refinedCount)} refined to sprint`}
            onClick={onAddRefined}
            disabled={running}
            reason={running && busy !== 'addRefined' ? WAIT : null}
            busy={busy === 'addRefined'}
            busyLabel="Adding…"
          />
        )}
        {adding.length > 0 && toAccept.length === 0 && (
          <Button
            label={`Add ${String(adding.length)} to sprint`}
            onClick={onAdd}
            disabled={running}
            reason={running && busy !== 'add' ? WAIT : null}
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
              reason={running && busy !== 'accept' ? WAIT : null}
              busy={busy === 'accept'}
              busyLabel="Adding…"
            />
            <Button
              label={`Add ${String(toAccept.length)} and start…`}
              variant="primary"
              onClick={onAcceptAndStart}
              disabled={running}
              reason={running && busy !== 'acceptAndStart' ? WAIT : null}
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
      {box === 'card' && (
        <>
          <NewCardForm draft={newCard} busy={creating} onChange={setNewCard} onCancel={close} />
          <div className={styles.formButtons}>
            <Button
              label="Cancel"
              onClick={close}
              disabled={creating}
              reason={creating ? 'Wait for this to finish' : null}
            />
            <Button
              label="Create card"
              variant="primary"
              onClick={() => {
                void create();
              }}
              disabled={!hasSummary || planBlocked !== null}
              reason={hasSummary ? planBlocked : 'Give the card a summary'}
              busy={creating}
              busyLabel="Creating…"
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
      {tabId === null ? (
        <div className={styles.bar}>{bar}</div>
      ) : (
        <ClaudePane tabId={tabId} actions={[]} bar={bar} dictateInto={box === null ? null : addSpoken} />
      )}
    </div>
  );
}
