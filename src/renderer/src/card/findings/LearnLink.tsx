import { useCallback, useRef, useState } from 'react';
import type { Finding } from '@shared/types/findings/finding';
import type { FindingLesson } from '@shared/types/findings/findingLesson';
import type { LessonSummary } from '@shared/types/learning/lessonSummary';
import { errorText } from '@shared/errors/errorText';
import { lessonClass } from '@shared/learning/lessonClass';
import { Button } from '@renderer/shell/blocks/Button';
import { Notice } from '@renderer/shell/blocks/Notice';
import { useDismiss } from '@renderer/shell/menu/useDismiss';
import { useMenuKeys } from '@renderer/shell/menu/useMenuKeys';
import { useMaple } from '@renderer/store';
import styles from './FindingCard.module.css';

type LearnLinkProps = { tabId: string; finding: Finding; working: boolean; lessons: readonly LessonSummary[] };

type Pending = FindingLesson['mode'] | 'open';

export function LearnLink({ tabId, finding, working, lessons }: LearnLinkProps) {
  const vaultDir = useMaple((s) => s.config?.data?.vaultDir ?? null);
  const projectKey = useMaple((s) => s.tabs.find((t) => t.id === tabId)?.projectKey ?? null);
  const learningTabId = useMaple(
    (s) => s.tabs.find((t) => t.kind === 'learning' && t.projectKey === projectKey)?.id ?? null,
  );
  const learningBusy = useMaple(
    (s) => learningTabId !== null && learningTabId in s.statuses && s.statuses[learningTabId].dot === 'working',
  );
  const showLesson = useMaple((s) => s.showLesson);
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const close = useCallback(() => {
    setOpen(false);
  }, []);
  useDismiss(root, open, close);
  const onMenuKeyDown = useMenuKeys(menu, open);

  if (vaultDir === null) {
    return null;
  }

  const run = async (what: Pending, call: () => Promise<void>): Promise<void> => {
    setOpen(false);
    setPending(what);
    setError(null);
    try {
      await call();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPending(null);
    }
  };

  const learn = (mode: FindingLesson['mode']) =>
    run(mode, async () => {
      const got = await window.maple.learning.fromFinding(tabId, finding.id, mode);
      if (got.learningTabId !== null) {
        showLesson(got.learningTabId, got.note);
      }
    });

  const openNote = (note: string) =>
    run('open', async () => {
      if (learningTabId !== null) {
        showLesson(learningTabId, note);
      } else if (projectKey !== null) {
        showLesson((await window.maple.tabs.openLearning(projectKey)).id, note);
      }
    });

  const lesson = finding.lesson ?? null;
  const nowReason = working ? 'Claude is working' : learningBusy ? 'The Learning session is busy' : null;
  const laterReason = working ? 'Claude is working' : null;
  const slug = lessonClass(finding.identity);
  const known = lesson === null && lessons.some((l) => l.slug === slug && l.hasLesson);
  const choices = [
    {
      mode: 'now' as const,
      label: 'Learn now',
      note: 'Opens Learning, and Claude starts teaching.',
      reason: nowReason,
    },
    { mode: 'later' as const, label: 'Save for later', note: 'Adds it to your learning list.', reason: laterReason },
  ];

  return (
    <div className={styles.decisions}>
      {lesson !== null && (
        <div className={styles.buttons}>
          <span className={styles.locked}>{lesson.mode === 'now' ? 'Lesson started' : 'Saved for later'}</span>
          <span aria-hidden="true">·</span>
          <Button
            label="Open lesson"
            variant="link"
            disabled={pending !== null}
            busy={pending === 'open'}
            busyLabel="Opening…"
            onClick={() => void openNote(lesson.note)}
          />
          {lesson.mode === 'later' && (
            <>
              <span aria-hidden="true">·</span>
              <Button
                label="Learn now"
                variant="link"
                disabled={nowReason !== null || pending !== null}
                reason={nowReason}
                busy={pending === 'now'}
                busyLabel="Starting…"
                onClick={() => void learn('now')}
              />
            </>
          )}
        </div>
      )}
      {known && (
        <div className={styles.buttons}>
          <Button
            label="Open the lesson on this kind of problem"
            variant="link"
            disabled={nowReason !== null || pending !== null}
            reason={nowReason}
            busy={pending === 'now'}
            busyLabel="Opening…"
            onClick={() => void learn('now')}
          />
        </div>
      )}
      {lesson === null && !known && (
        <div ref={root} className={styles.menuAnchor}>
          <Button
            label="Learn about this kind of problem"
            variant="link"
            busy={pending !== null}
            busyLabel="Saving…"
            haspopup="menu"
            expanded={open}
            onClick={() => {
              setOpen(!open);
            }}
          />
          {open && (
            <div ref={menu} role="menu" className={styles.menu} onKeyDown={onMenuKeyDown}>
              {choices.map(({ mode, label, note, reason }) => (
                <button
                  key={mode}
                  type="button"
                  role="menuitem"
                  disabled={reason !== null}
                  onClick={() => void learn(mode)}
                >
                  <span>{label}</span>
                  <span className={styles.menuNote}>{reason ?? note}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {error !== null && <Notice tone="danger">{error}</Notice>}
    </div>
  );
}
