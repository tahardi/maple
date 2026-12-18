import { errorText } from '@shared/errors/errorText';
import type { BetaList } from '@shared/types/beta/betaList';
import type { TabState } from '@shared/types/tabs/tabState';
import { useEffect, useState } from 'react';
import { ClaudePane } from '@renderer/claude/ClaudePane';
import { Button } from '@renderer/shell/blocks/Button';
import { Notice } from '@renderer/shell/blocks/Notice';
import { BetaNameForm } from './BetaNameForm';
import styles from './BetaTab.module.css';

export function BetaTab({ tab }: { tab: TabState }) {
  const [list, setList] = useState<BetaList>({ current: null, sessions: [] });
  const [naming, setNaming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    window.maple.tabs.betaSessions().then(
      (next) => {
        if (live) {
          setList(next);
        }
      },
      (err: unknown) => {
        if (live) {
          setError(errorText(err));
        }
      },
    );
    return () => {
      live = false;
    };
  }, [tab.sessionId]);

  const run = (work: Promise<TabState>) => {
    setBusy(true);
    setError(null);
    work.then(
      () => {
        setBusy(false);
        setNaming(false);
      },
      (err: unknown) => {
        setBusy(false);
        setError(errorText(err));
      },
    );
  };

  return (
    <div className={styles.tab} data-testid="beta-tab">
      <nav aria-label="Beta sessions" className={styles.sessions}>
        <Button
          label="New session"
          onClick={() => {
            setNaming(true);
          }}
        />
        {naming && (
          <BetaNameForm
            busy={busy}
            onStart={(text) => {
              run(window.maple.tabs.startBeta(tab.projectKey, text));
            }}
            onCancel={() => {
              setNaming(false);
            }}
          />
        )}
        {error !== null && (
          <Notice
            tone="danger"
            onDismiss={() => {
              setError(null);
            }}
          >
            {error}
          </Notice>
        )}
        {list.sessions.map((session) => (
          <button
            key={session.sessionId}
            type="button"
            className={styles.session}
            aria-current={session.sessionId === list.current ? 'true' : undefined}
            onClick={() => {
              run(window.maple.tabs.resumeBeta(tab.projectKey, session.sessionId));
            }}
          >
            <span>{session.name}</span>
            <span className={styles.date}>{new Date(session.startedAt).toLocaleDateString()}</span>
          </button>
        ))}
        <p className={styles.warning}>Changes land on the beta branch right away. Nothing here is reviewed.</p>
      </nav>
      <div className={styles.claude}>
        <ClaudePane tabId={tab.id} actions={[]} />
      </div>
    </div>
  );
}
