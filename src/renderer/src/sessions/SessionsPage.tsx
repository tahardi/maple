import { errorText } from '@shared/errors/errorText';
import { MERGE_MAIN } from '@shared/sessionList/mergeMain';
import { DOT_LABELS } from '@shared/status/dots';
import type { ListKind } from '@shared/types/sessionList/listKind';
import type { ListedSession } from '@shared/types/sessionList/listedSession';
import type { SessionList } from '@shared/types/sessionList/sessionList';
import type { Dot } from '@shared/types/tabs/dot';
import type { TabState } from '@shared/types/tabs/tabState';
import { useEffect, useState } from 'react';
import { useStoredFlag } from '@renderer/shell/stored/useStoredFlag';
import { ClaudePane } from '@renderer/claude/ClaudePane';
import { Button } from '@renderer/shell/blocks/Button';
import { Notice } from '@renderer/shell/blocks/Notice';
import { ConfirmDialog } from '@renderer/shell/ConfirmDialog';
import tabStyles from '@renderer/shell/tabs/TabBar.module.css';
import { useMaple } from '@renderer/store';
import { LIST_PAGES } from './listPages';
import { SessionMenu } from './SessionMenu';
import { SessionNameForm } from './SessionNameForm';
import styles from './SessionsPage.module.css';

type Props = { kind: ListKind; active: TabState | null; tabs: readonly TabState[] };

export function SessionsPage({ kind, active, tabs }: Props) {
  const page = LIST_PAGES[kind];
  const projectKey = useMaple((s) => s.projectKey);
  const statuses = useMaple((s) => s.statuses);
  const seen = useMaple((s) => s.seen);
  const markSeen = useMaple((s) => s.markSeen);
  const markUnread = useMaple((s) => s.markUnread);
  const activate = useMaple((s) => s.activate);
  const closeTab = useMaple((s) => s.closeTab);
  const [list, setList] = useState<SessionList>({ current: null, sessions: [] });
  const [naming, setNaming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);
  const [closing, setClosing] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ tabId: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ tabId: string; x: number; y: number } | null>(null);
  const [query, setQuery] = useState('');
  const [showMerges, setShowMerges] = useStoredFlag('maple.showMerges', false);
  const [loaded, setLoaded] = useState(false);
  const [focus, setFocus] = useState<{ tabId: string | null; n: number }>({ tabId: null, n: 0 });
  const openTabs = tabs.map((t) => `${t.id}:${t.sessionId}`).join(',');

  useEffect(() => {
    let live = true;
    window.maple.tabs.sessionList(kind).then(
      (next) => {
        if (live) {
          setList(next);
          setLoaded(true);
        }
      },
      (err: unknown) => {
        if (live) {
          setError(errorText(err));
          setLoaded(true);
        }
      },
    );
    return () => {
      live = false;
    };
  }, [kind, openTabs]);

  const focusOn = (tabId: string) => {
    setFocus((f) => ({ tabId, n: f.n + 1 }));
  };

  const run = (work: Promise<TabState>, sessionId: string | null) => {
    setBusy(true);
    setOpening(sessionId);
    setError(null);
    work.then(
      (tab) => {
        setBusy(false);
        setOpening(null);
        setNaming(false);
        focusOn(tab.id);
        activate(tab.id);
      },
      (err: unknown) => {
        setBusy(false);
        setOpening(null);
        setError(errorText(err));
      },
    );
  };

  const close = (tabId: string) => {
    setClosing(tabId);
    setError(null);
    closeTab(tabId, false).then(
      () => {
        setClosing(null);
      },
      (err: unknown) => {
        setClosing(null);
        setError(errorText(err));
      },
    );
  };

  const tabOf = (session: ListedSession) => tabs.find((t) => t.id === session.tabId);
  const pick = (session: ListedSession) => {
    const tab = tabOf(session);
    if (tab !== undefined) {
      focusOn(tab.id);
      activate(tab.id);
    } else if (projectKey !== null) {
      run(window.maple.tabs.resumeListed(kind, projectKey, session.sessionId), session.sessionId);
    }
  };
  const dotOf = (session: ListedSession): Dot | null => {
    const tab = tabOf(session);
    return tab === undefined || !Object.hasOwn(statuses, tab.id) ? null : statuses[tab.id].dot;
  };
  const readOf = (tabId: string): boolean =>
    Object.hasOwn(statuses, tabId) &&
    (statuses[tabId].dot === 'idle' || (Object.hasOwn(seen, tabId) && seen[tabId] === statuses[tabId].dot));
  const nameOf = (session: ListedSession): string =>
    page.prefix !== null && session.name.startsWith(`${page.prefix} `)
      ? session.name.slice(page.prefix.length + 1)
      : session.name;
  const needle = query.trim().toLowerCase();
  const found = list.sessions.filter((s) => nameOf(s).toLowerCase().includes(needle));
  const open = found.filter((s) => tabOf(s) !== undefined);
  const allClosed = found.filter((s) => tabOf(s) === undefined);
  const isMerge = (s: ListedSession) => nameOf(s).startsWith(MERGE_MAIN);
  const merges = needle === '' ? allClosed.filter(isMerge).length : 0;
  const closed = merges > 0 && !showMerges ? allClosed.filter((s) => !isMerge(s)) : allClosed;
  const row = (session: ListedSession) => {
    const tab = tabOf(session);
    const name = nameOf(session);
    const dot = dotOf(session);
    return (
      <div
        key={session.sessionId}
        className={styles.session}
        data-open={tab !== undefined}
        data-dot={dot ?? undefined}
        onContextMenu={(e) => {
          if (tab !== undefined && (dot === 'waiting' || dot === 'ready' || dot === 'idle')) {
            e.preventDefault();
            setMenu({ tabId: tab.id, x: e.clientX, y: e.clientY });
          }
        }}
      >
        {dot !== null && (
          <span className={styles.dot}>
            <span role="img" className={tabStyles.dot} data-dot={dot} aria-label={DOT_LABELS[dot]} />
          </span>
        )}
        <Button
          label={name}
          detail={new Date(session.startedAt).toLocaleDateString()}
          current={session.sessionId === active?.sessionId}
          disabled={busy}
          busy={opening === session.sessionId}
          busyLabel="Opening…"
          onClick={() => {
            pick(session);
          }}
        />
        {tab !== undefined && (
          <span className={styles.close}>
            <Button
              label="×"
              ariaLabel={`Close ${name}`}
              variant="ghost"
              busy={closing === tab.id}
              busyLabel="Closing…"
              onClick={() => {
                setAsking({ tabId: tab.id, name });
              }}
            />
          </span>
        )}
      </div>
    );
  };

  return (
    <div className={styles.tab} data-testid={`${kind}-page`} data-kind={kind}>
      <nav aria-label={page.nav} className={styles.sessions}>
        <div className={styles.start}>
          <Button
            label={page.start}
            variant="primary"
            onClick={() => {
              setNaming(true);
            }}
          />
        </div>
        {page.warning !== null && <Notice tone="warning">{page.warning}</Notice>}
        {page.about !== null && <p className={styles.note}>{page.about}</p>}
        {naming && (
          <SessionNameForm
            busy={busy}
            onStart={(text) => {
              if (projectKey !== null) {
                run(window.maple.tabs.startListed(kind, projectKey, text), null);
              }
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
        <input
          type="search"
          className={styles.search}
          aria-label={page.search}
          placeholder={page.search}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
          }}
        />
        {!loaded && (
          <p role="status" className={styles.note}>
            Loading sessions…
          </p>
        )}
        {open.length > 0 && <h3 className={styles.heading}>{page.running}</h3>}
        {open.map(row)}
        {allClosed.length > 0 && <h3 className={styles.heading}>{page.closed}</h3>}
        {merges > 0 && (
          <label className={styles.toggle}>
            <input
              type="checkbox"
              checked={showMerges}
              onChange={(e) => {
                setShowMerges(e.target.checked);
              }}
            />
            Show merge main vibes ({merges})
          </label>
        )}
        {closed.map(row)}
        {kind === 'vibe' && (
          <div className={styles.promote}>
            <div className={styles.start}>
              <Button
                label="Promote"
                variant="primary"
                disabled={active === null}
                reason={active === null ? 'Open a vibe to promote from it' : null}
                onClick={() => {
                  if (active !== null) {
                    window.maple.session.sendPrompt(active.id, '/promote');
                  }
                }}
              />
            </div>
            <p className={styles.note}>
              Groups Vibemode work not yet on main by feature and files cards for the ones you pick.
            </p>
          </div>
        )}
      </nav>
      {menu !== null && (
        <SessionMenu
          x={menu.x}
          y={menu.y}
          unread={!readOf(menu.tabId)}
          onToggleRead={() => {
            if (readOf(menu.tabId)) {
              markUnread(menu.tabId);
            } else {
              markSeen([menu.tabId]);
              window.maple.tabs.markRead(menu.tabId);
            }
            setMenu(null);
          }}
          onDismiss={() => {
            setMenu(null);
          }}
        />
      )}
      {asking !== null && (
        <ConfirmDialog
          title={`Close ${asking.name}?`}
          body="The session ends. You can resume it later from the closed list."
          confirmLabel="Close session"
          danger
          onConfirm={() => {
            setAsking(null);
            close(asking.tabId);
          }}
          onCancel={() => {
            setAsking(null);
          }}
        />
      )}
      <div className={styles.claude}>
        {active === null && <p className={styles.empty}>{page.empty}</p>}
        {tabs.map((tab) => (
          <div key={tab.id} className={styles.pane} hidden={tab.id !== active?.id}>
            <ClaudePane tabId={tab.id} actions={[]} focusRequest={tab.id === focus.tabId ? focus.n : 0} />
          </div>
        ))}
      </div>
    </div>
  );
}
