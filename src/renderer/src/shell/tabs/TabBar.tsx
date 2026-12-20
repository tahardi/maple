import type { TabState } from '@shared/types/tabs/tabState';
import { useState } from 'react';
import { useMaple } from '@renderer/store';
import { ConfirmDialog } from '@renderer/shell/ConfirmDialog';
import { Inbox } from '@renderer/shell/Inbox';
import { ProjectMenu } from '@renderer/shell/ProjectMenu';
import { Notice } from '@renderer/shell/blocks/Notice';
import { ChannelMenu } from '@renderer/shell/channel/ChannelMenu';
import styles from './TabBar.module.css';
import { tabLabel } from './tabLabel';
import { useTabKeys } from './useTabKeys';
import { errorText } from '@shared/errors/errorText';
import { DOT_LABELS } from '@shared/status/dots';
import type { ListKind } from '@shared/types/sessionList/listKind';
import { shownPage } from './shownPage';

const SYNC_LABELS = { queued: 'Sync queued', syncing: 'Syncing with main' } as const;

export function TabBar() {
  useTabKeys();
  const tabs = useMaple((s) => s.tabs);
  const projectKey = useMaple((s) => s.projectKey);
  const activeTabId = useMaple((s) => s.activeTabId);
  const activate = useMaple((s) => s.activate);
  const statuses = useMaple((s) => s.statuses);
  const confirmClose = useMaple((s) => s.confirmClose);
  const closeTab = useMaple((s) => s.closeTab);
  const cancelClose = useMaple((s) => s.cancelClose);
  const [pinnedError, setPinnedError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [closingId, setClosingId] = useState<string | null>(null);
  const page = useMaple((s) => s.page);
  const pageTabs = useMaple((s) => s.pageTabs);
  const openPage = useMaple((s) => s.openPage);
  const cardTabs = tabs.filter((t) => t.projectKey === projectKey && t.kind === 'card');
  const vaultTab = tabs.find((t) => t.projectKey === projectKey && t.kind === 'vault');
  const shown = shownPage(tabs, activeTabId, page);
  const dotOf = (id: string) => (Object.hasOwn(statuses, id) ? statuses[id].dot : undefined);
  const syncOf = (id: string) => (Object.hasOwn(statuses, id) ? statuses[id].sync : null);
  const openPinned = (existing: TabState | undefined, open: (projectKey: string) => Promise<TabState | null>) => {
    setPinnedError(null);
    if (existing) {
      activate(existing.id);
      return;
    }
    if (projectKey === null) {
      return;
    }
    open(projectKey).then(
      (tab) => {
        if (tab !== null) {
          activate(tab.id);
        }
      },
      (err: unknown) => {
        setPinnedError(errorText(err));
      },
    );
  };
  const listItem = (kind: ListKind, label: string) => {
    const ofKind = tabs.filter((t) => t.kind === kind);
    const last = ofKind.find((t) => t.id === pageTabs[kind]) ?? ofKind.at(0);
    return {
      key: kind,
      id: null,
      label,
      dot: undefined,
      sync: null,
      selected: shown === kind,
      onClick: () => {
        openPinned(last, (key) =>
          window.maple.tabs.openList(kind, key).then((tab) => {
            if (tab === null) {
              openPage(kind);
            }
            return tab;
          }),
        );
      },
    };
  };
  const pinned = [
    {
      key: 'home',
      id: null,
      label: 'Home',
      dot: undefined,
      sync: null,
      selected: activeTabId === null && page === null,
      onClick: () => {
        activate(null);
      },
    },
    {
      key: 'vault',
      id: null,
      label: 'Vaults',
      dot: undefined,
      sync: null,
      selected: vaultTab !== undefined && vaultTab.id === activeTabId,
      onClick: () => {
        openPinned(vaultTab, (key) => window.maple.tabs.openVault(key));
      },
    },
    listItem('beta', 'Vibes'),
    listItem('general', 'Sessions'),
  ];
  const cardItems = cardTabs.map((t) => ({
    key: t.id,
    id: t.id,
    label: t.cardKey ?? t.id,
    dot: dotOf(t.id),
    sync: syncOf(t.id),
    selected: t.id === activeTabId,
    onClick: () => {
      activate(t.id);
    },
  }));
  const renderItem = ({ id, ...item }: (typeof pinned)[number] | (typeof cardItems)[number]) => (
    <div key={item.key} className={item.selected ? `${styles.item} ${styles.active}` : styles.item}>
      <button
        role="tab"
        aria-selected={item.selected}
        className={styles.tab}
        data-variant="ghost"
        onClick={item.onClick}
      >
        {item.dot && <span role="img" className={styles.dot} data-dot={item.dot} aria-label={DOT_LABELS[item.dot]} />}
        {item.label}
        {item.sync !== null && (
          <span
            className={styles.sync}
            data-sync={item.sync}
            aria-label={SYNC_LABELS[item.sync]}
            title={SYNC_LABELS[item.sync]}
          >
            ↻
          </span>
        )}
      </button>
      {id !== null && (
        <button
          className={styles.close}
          data-variant="ghost"
          aria-label={`Close ${item.label}`}
          title="Close (Ctrl+Shift+W)"
          aria-keyshortcuts="Control+Shift+W"
          disabled={closingId === id}
          aria-busy={closingId === id ? true : undefined}
          onClick={() => {
            setClosingId(id);
            setPinnedError(null);
            closeTab(id, false).then(
              () => {
                setClosingId(null);
              },
              (err: unknown) => {
                setClosingId(null);
                setPinnedError(errorText(err));
              },
            );
          }}
        >
          ×
        </button>
      )}
    </div>
  );
  const closing = tabs.find((t) => t.id === confirmClose);

  return (
    <div className={styles.bar}>
      <Inbox />
      <ProjectMenu />
      <div role="tablist" className={styles.tabs}>
        {pinned.map(renderItem)}
        <div className={styles.divider} aria-hidden="true" data-testid="pinned-divider" />
        {cardItems.map(renderItem)}
      </div>
      {pinnedError !== null && <Notice tone="danger">{pinnedError}</Notice>}
      <ChannelMenu />
      {closing && (
        <ConfirmDialog
          title="Close tab?"
          body={`${closing.name ?? tabLabel(closing)} is still working. Close anyway?`}
          confirmLabel="Close"
          danger
          busy={confirming}
          busyLabel="Closing…"
          onConfirm={() => {
            setConfirming(true);
            setPinnedError(null);
            closeTab(closing.id, true).then(
              () => {
                setConfirming(false);
              },
              (err: unknown) => {
                setConfirming(false);
                setPinnedError(errorText(err));
              },
            );
          }}
          onCancel={cancelClose}
        />
      )}
    </div>
  );
}
