import type { ReviewComment } from '@shared/types/github/reviewComment';
import type { TabState } from '@shared/types/tabs/tabState';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStoredFlag } from '@renderer/shell/stored/useStoredFlag';
import { ClaudePane } from '../claude/ClaudePane';
import { ConfirmDialog } from '../shell/ConfirmDialog';
import { useMaple } from '../store';
import { buildTree } from '@renderer/card/viewer/tree/buildTree';
import { cardActions } from './cardActions';
import { CardHeader } from './CardHeader';
import styles from './CardTab.module.css';
import { FileTree } from '@renderer/card/viewer/tree/FileTree';
import { FileViewer } from '@renderer/card/viewer/FileViewer';
import { Notice } from '../shell/blocks/Notice';
import { Button } from '../shell/blocks/Button';
import { errorText } from '@shared/errors/errorText';
import { CiBadge } from './CiBadge';
import { WorktreeMenu } from '@renderer/card/viewer/tree/WorktreeMenu';
import { folderName } from '@renderer/card/viewer/tree/folderName';
import { QuickOpen } from '@renderer/card/viewer/quickOpen/QuickOpen';
import { PR_DESCRIPTION } from '@renderer/card/viewer/tabs/prDescription';
import { CARD_DESCRIPTION } from '@renderer/card/viewer/tabs/cardDescription';
import { useReviewDrafts } from '@renderer/card/reviewDrafts/useReviewDrafts';
import { TerminalPane } from '@renderer/card/terminal/TerminalPane';
import { useCardData } from './useCardData';
import { useApproveFlow } from './approve/useApproveFlow';
import { approveBlocker } from './approve/approveBlocker';
import { ApproveButton } from './approve/ApproveButton';
import { SubmitReviewButtons } from './submitReview/SubmitReviewButtons';
import { useWorktreeState } from './useWorktreeState';
import { useColumnDrag } from '@renderer/shell/split/useColumnDrag';
import { SplitHandle } from '@renderer/shell/split/SplitHandle';
import { splitSize } from '@renderer/shell/split/splitSize';
import { useOpenFiles } from '@renderer/card/viewer/tabs/useOpenFiles';
import { useQuickOpenKeys, type QuickOpenMode } from '@renderer/card/viewer/quickOpen/useQuickOpenKeys';
import { namedNotes } from '@renderer/card/vault/namedNotes';
import { useVault } from '@renderer/card/vault/useVault';
import { vaultBadges } from '@renderer/card/vault/vaultBadges';
import { writtenNotes } from '@renderer/card/vault/writtenNotes';
import { useViewed } from '@renderer/card/viewer/tree/useViewed';
import { VAULT_PREFIX, VaultSwitch, type TreeView } from '@renderer/card/vault/VaultSwitch';

const WAITING = 'Waiting for worktree…';
const MERGED = 'Merged, worktree removed';
const CLOSED = 'Closed, worktree removed';
const NO_LINE_COMMENTS: readonly ReviewComment[] = [];

export function CardTab({ tab }: { tab: TabState }) {
  const {
    changes,
    files,
    filesError,
    repo,
    pr,
    open,
    review,
    reviewUpdated,
    reloadReview,
    card,
    cost,
    outsideSprint,
    search,
  } = useCardData(tab);
  const config = useMaple((s) => s.config?.data ?? null);
  const dot = useMaple((s) => (tab.id in s.statuses ? s.statuses[tab.id].dot : 'idle'));
  const closeTab = useMaple((s) => s.closeTab);
  const active = useMaple((s) => s.activeTabId === tab.id);
  const reviewDrafts = useReviewDrafts(tab.id);
  const body = useRef<HTMLDivElement>(null);
  const middle = useRef<HTMLDivElement>(null);
  const left = useColumnDrag(body, {
    storageKey: 'maple.columns.left',
    initial: 240,
    min: 120,
    max: 480,
    toSize: (rect, p) =>
      splitSize(rect, { x: p.clientX, y: p.clientY }, { axis: 'x', edge: 'start', unit: 'px', min: 120, max: 480 }),
  });
  const right = useColumnDrag(body, {
    storageKey: 'maple.columns.right',
    initial: 32,
    min: 10,
    max: 80,
    toSize: (rect, p) =>
      splitSize(rect, { x: p.clientX, y: p.clientY }, { axis: 'x', edge: 'end', unit: '%', min: 10, max: 80 }),
  });
  const terminalDrag = useColumnDrag(middle, {
    storageKey: 'maple.split.cardTerminal',
    initial: 35,
    min: 10,
    max: 80,
    toSize: (rect, p) =>
      splitSize(rect, { x: p.clientX, y: p.clientY }, { axis: 'y', edge: 'end', unit: '%', min: 10, max: 80 }),
  });
  const [changedOverride, setChangedOverride] = useWorktreeState<boolean | null>(tab.worktreePath, null);
  const openFiles = useOpenFiles(tab.worktreePath, {
    pr: Boolean(pr?.data),
    card: card !== null && pr !== null && pr.data === null,
  });
  const { activeFile, open: openFile, pin: pinFile } = openFiles;
  const [quickOpen, setQuickOpen] = useState<QuickOpenMode | null>(null);
  const cardKey = tab.cardKey ?? '';
  const [terminalShown, setTerminalShown] = useStoredFlag(`maple.cardTerminal.${cardKey}`, false);
  const [terminalOpened, setTerminalOpened] = useState(terminalShown);
  const terminal = terminalShown ? 'shown' : terminalOpened ? 'hidden' : 'closed';
  const [tryRuns, setTryRuns] = useState(0);
  const [confirmingTry, setConfirmingTry] = useState(false);
  const [closing, setClosing] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);
  const [viewOverride, setViewOverride] = useState<TreeView | null>(null);
  const [vaultChangedOnly, setVaultChangedOnly] = useStoredFlag('maple.vaultChangedOnly', true);
  const changedOnly = changedOverride ?? Boolean(pr?.data);
  const pinned = review?.data ?? null;
  const changed = pinned?.files ?? changes?.files ?? [];
  const viewedScope =
    tab.worktreePaths.length > 1 && tab.worktreePath !== null ? `${folderName(tab.worktreePath)}:` : '';
  const { viewed, toggle: toggleViewed } = useViewed(cardKey, changed, viewedScope);
  const [lineComments, setLineComments] = useState<readonly ReviewComment[]>([]);
  const prOpen = pr?.data?.state === 'OPEN';
  const shownComments = prOpen ? lineComments : NO_LINE_COMMENTS;
  const draftComments = reviewDrafts.data?.comments;
  const commented = useMemo(
    () => new Set([...shownComments, ...(draftComments ?? [])].map((c) => c.path)),
    [shownComments, draftComments],
  );
  const unviewed = changed.length - viewed.size;
  const worktreeExists = tab.worktreePath !== null;
  useQuickOpenKeys(active && worktreeExists ? setQuickOpen : null);
  const wontDo = card?.labels.includes('wont-do') ?? false;
  const placeholder = card?.status === 'Done' ? (wontDo ? CLOSED : MERGED) : WAITING;
  const hintsNoPr = card?.status === 'In Review' || outsideSprint;
  const view = viewOverride ?? (worktreeExists ? 'worktree' : 'vault');
  const showsVault = view === 'vault';
  const vault = useVault(tab.id, showsVault);
  const badges = vaultBadges(vault.vaults);
  const recent = writtenNotes(vault.notes, [
    ...vault.written,
    ...namedNotes(
      card?.descriptionMd ?? '',
      vault.notes.map((note) => note.path),
    ),
  ]);
  const blocker = approveBlocker({ dot, pr: pr?.data ?? null, open, review: pinned, worktreeExists });
  const approval = useApproveFlow(
    tab.id,
    pinned,
    unviewed,
    blocker !== null,
    prOpen ? (pr.data?.url ?? null) : null,
    open,
  );
  const reloadPinnedReview = () => {
    approval.clearError();
    reloadReview();
  };
  const actions =
    config === null || tab.review === true
      ? []
      : cardActions({
          config,
          cardKey,
          pr: pr?.data ?? null,
          worktreeExists,
          send: (text) => {
            window.maple.session.sendPrompt(tab.id, text);
          },
        });

  const runTry = () => {
    setConfirmingTry(false);
    setTerminalShown(true);
    setTerminalOpened(true);
    setTryRuns((n) => n + 1);
  };
  const toggleTerminal = () => {
    setTerminalShown((shown) => !shown);
    setTerminalOpened(true);
  };

  useEffect(() => {
    if (!active) {
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.key === '`') {
        e.preventDefault();
        setTerminalShown((shown) => !shown);
        setTerminalOpened(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [active, setTerminalShown]);

  return (
    <div className={styles.tab} data-testid="card-tab">
      <CardHeader
        cardKey={cardKey}
        card={card}
        review={tab.review === true}
        pr={pr}
        search={hintsNoPr ? search : null}
        ci={pr?.data && <CiBadge pr={pr.data} reviewError={review?.error ?? null} />}
        reviewedSha={pinned?.headSha ?? null}
        reviewUpdated={reviewUpdated}
        branch={repo?.branch ?? null}
        cost={cost}
        onOpenCard={() => {
          openFile(CARD_DESCRIPTION, null, true);
        }}
        onOpenPr={() => {
          openFile(PR_DESCRIPTION, null, true);
        }}
        submit={
          tab.review === true ? (
            <SubmitReviewButtons tabId={tab.id} pr={pr?.data ?? null} drafts={reviewDrafts} dot={dot} />
          ) : undefined
        }
      />
      <div ref={body} className={styles.body}>
        <div className={styles.left} style={{ width: left.size }} data-testid="tree-slot">
          <VaultSwitch view={view} onChange={setViewOverride} onRefresh={vault.refresh} />
          {showsVault && vault.error !== null && <Notice tone="danger">{vault.error}</Notice>}
          {!showsVault && tab.worktreePath !== null && tab.worktreePaths.length > 1 && (
            <WorktreeMenu
              label={repo?.name ?? folderName(tab.worktreePath)}
              paths={tab.worktreePaths}
              selected={tab.worktreePath}
              onSelect={(path) => void window.maple.tabs.selectWorktree(tab.id, path)}
            />
          )}
          {!showsVault && tab.worktreePath !== null && filesError !== null && (
            <Notice tone="danger">{filesError}</Notice>
          )}
          {showsVault ? (
            <FileTree
              key="vault"
              nodes={buildTree(
                [...vault.vaults.map((v) => `${v.name}/`), ...vault.notes.map((note) => note.path)],
                recent,
                vaultChangedOnly,
              )}
              selected={activeFile?.startsWith(VAULT_PREFIX) ? activeFile.slice(VAULT_PREFIX.length) : null}
              onSelect={(path) => {
                openFile(`${VAULT_PREFIX}${path}`);
              }}
              onPin={(path) => {
                pinFile(`${VAULT_PREFIX}${path}`);
              }}
              changedOnly={vaultChangedOnly}
              onToggle={setVaultChangedOnly}
              changedCount={recent.length}
              folderBadges={badges}
            />
          ) : tab.worktreePath === null ? (
            <div className={styles.waiting}>{placeholder}</div>
          ) : (
            <FileTree
              key="worktree"
              nodes={buildTree(files, changed, changedOnly)}
              selected={activeFile}
              onSelect={openFile}
              onPin={pinFile}
              changedOnly={changedOnly}
              onToggle={(on) => {
                setChangedOverride(() => on);
              }}
              changedCount={changed.length}
              viewed={viewed}
              onToggleViewed={toggleViewed}
              commented={commented}
            />
          )}
        </div>
        <SplitHandle drag={left} axis="x" label="Resize file tree" />
        <div ref={middle} className={styles.middle} data-testid="viewer-slot">
          <div className={styles.viewer}>
            {tab.worktreePath === null && !showsVault ? (
              <div className={styles.waiting}>{placeholder}</div>
            ) : (
              <FileViewer
                tabId={tab.id}
                openFiles={openFiles.files}
                preview={openFiles.preview}
                onPin={pinFile}
                activeFile={activeFile}
                onActivate={openFiles.activate}
                onCloseFiles={openFiles.close}
                prBody={pr?.data?.body ?? null}
                cardBody={card?.descriptionMd}
                canComment={prOpen}
                prFetchedAt={pr?.fetchedAt ?? null}
                onComments={setLineComments}
                line={openFiles.line}
                review={pinned}
                onReloadReview={reloadPinnedReview}
                reviewDrafts={reviewDrafts}
                noteChanges
              />
            )}
          </div>
          <div className={styles.terminalBar}>
            {repo?.hasTry === true && (
              <button
                aria-label="Run make try"
                onClick={() => {
                  if (tab.review === true) {
                    setConfirmingTry(true);
                  } else {
                    runTry();
                  }
                }}
              >
                Make try
              </button>
            )}
            <button
              aria-pressed={terminal === 'shown'}
              title="Show or hide the terminal (Ctrl+`)"
              aria-keyshortcuts="Control+`"
              onClick={toggleTerminal}
            >
              Terminal
            </button>
          </div>
          {terminal === 'shown' && <SplitHandle drag={terminalDrag} axis="y" label="Resize terminal" />}
          {terminal !== 'closed' && (
            <div
              className={styles.terminal}
              style={{ height: `${String(terminalDrag.size)}%` }}
              hidden={terminal === 'hidden'}
            >
              <TerminalPane tabId={tab.id} worktreePath={tab.worktreePath} tryRuns={tryRuns} />
            </div>
          )}
        </div>
        <SplitHandle drag={right} axis="x" label="Resize Claude pane" />
        <div className={styles.right} style={{ width: `${String(right.size)}%` }} data-testid="claude-slot">
          {card?.status === 'Done' && !worktreeExists && (
            <Notice tone="success">
              <span>{wontDo ? 'Closed' : 'Merged'}</span>
              <Button
                label="Close tab"
                busy={closing}
                busyLabel="Closing…"
                onClick={() => {
                  setClosing(true);
                  setCloseError(null);
                  closeTab(tab.id, false).then(
                    () => {
                      setClosing(false);
                    },
                    (err: unknown) => {
                      setClosing(false);
                      setCloseError(errorText(err));
                    },
                  );
                }}
              />
            </Notice>
          )}
          {closeError !== null && <Notice tone="danger">{closeError}</Notice>}
          <ClaudePane
            tabId={tab.id}
            actions={actions}
            approve={
              tab.review === true ? null : (
                <>
                  <ApproveButton
                    count={open.length}
                    blocker={blocker}
                    busy={approval.approving}
                    onClick={approval.approve}
                    onReloadReview={reloadPinnedReview}
                  />
                  {approval.error !== null && <Notice tone="danger">{approval.error}</Notice>}
                </>
              )
            }
          />
        </div>
      </div>
      {approval.dialog !== null && (
        <ConfirmDialog
          title={approval.dialog.title}
          body={approval.dialog.body}
          confirmLabel="Approve & merge"
          danger={approval.dialog.danger}
          onConfirm={approval.confirm}
          onCancel={approval.cancel}
        />
      )}
      {confirmingTry && (
        <ConfirmDialog
          title="Run the collaborator's code?"
          body={
            "Make try runs the collaborator's code from their PR branch on the machine your sessions use. " +
            'It can read the GitHub and Jira tokens there, so look through the changes first.'
          }
          confirmLabel="Run their code"
          danger
          onConfirm={runTry}
          onCancel={() => {
            setConfirmingTry(false);
          }}
        />
      )}
      {quickOpen !== null && (
        <QuickOpen
          tabId={tab.id}
          files={files}
          mode={quickOpen}
          onOpen={(path, at) => {
            setQuickOpen(null);
            openFile(path, at);
          }}
          onClose={() => {
            setQuickOpen(null);
          }}
        />
      )}
    </div>
  );
}
