import { errorText } from '@shared/errors/errorText';
import type { TabState } from '@shared/types/tabs/tabState';
import { useRef, useState, type KeyboardEvent } from 'react';
import { ClaudePane } from '@renderer/claude/ClaudePane';
import { buildTree } from '@renderer/card/viewer/tree/buildTree';
import { closeFiles } from '@renderer/card/viewer/tabs/closeFiles';
import { FileTree } from '@renderer/card/viewer/tree/FileTree';
import { folderName } from '@renderer/card/viewer/tree/folderName';
import { FileViewer } from '@renderer/card/viewer/FileViewer';
import { useVault } from '@renderer/card/vault/useVault';
import { VAULT_PREFIX } from '@renderer/card/vault/VaultSwitch';
import { useMaple } from '@renderer/store';
import { Button } from '@renderer/shell/blocks/Button';
import { Notice } from '@renderer/shell/blocks/Notice';
import { SplitHandle } from '@renderer/shell/split/SplitHandle';
import { splitSize } from '@renderer/shell/split/splitSize';
import { useColumnDrag } from '@renderer/shell/split/useColumnDrag';
import { NameBox } from './NameBox';
import { NoteMenu } from './NoteMenu';
import { inFolder } from './path/inFolder';
import { movedPath } from './path/movedPath';
import { parentOf } from './path/parentOf';
import type { VaultMove } from './path/vaultMove';
import styles from './VaultTab.module.css';

export function VaultTab({ tab }: { tab: TabState }) {
  const [openFiles, setOpenFiles] = useState<readonly string[]>([]);
  const [activeFile, setActiveFile] = useState<string | null>(null);
  const vault = useVault(tab.id, true);
  const vaultDir = useMaple((s) => s.config?.data?.vaultDir ?? null);
  const drafts = useMaple((s) => s.drafts);
  const moveVault = useMaple((s) => s.moveVault);
  const moves = useMaple((s) => s.vaultMoves);
  const [applied, setApplied] = useState(moves.length);
  const [folder, setFolder] = useState('');
  const [naming, setNaming] = useState<'note' | 'folder' | null>(null);
  const [busy, setBusy] = useState(false);
  const [madeFolders, setMadeFolders] = useState<readonly string[]>([]);
  const [editFile, setEditFile] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ path: string; x: number; y: number } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dragged, setDragged] = useState<{ path: string; dir: boolean } | null>(null);
  const [overRoot, setOverRoot] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const left = useColumnDrag(body, {
    storageKey: 'maple.split.vaultTree',
    initial: 240,
    min: 120,
    max: 480,
    toSize: (rect, p) =>
      splitSize(rect, { x: p.clientX, y: p.clientY }, { axis: 'x', edge: 'start', unit: 'px', min: 120, max: 480 }),
  });
  const right = useColumnDrag(body, {
    storageKey: 'maple.split.vaultClaude',
    initial: 32,
    min: 10,
    max: 80,
    toSize: (rect, p) =>
      splitSize(rect, { x: p.clientX, y: p.clientY }, { axis: 'x', edge: 'end', unit: '%', min: 10, max: 80 }),
  });

  const openNote = (path: string) => {
    const file = `${VAULT_PREFIX}${path}`;
    setOpenFiles((files) => (files.includes(file) ? files : [...files, file]));
    setActiveFile(file);
  };

  const closeTabs = (paths: readonly string[]) => {
    const next = closeFiles(openFiles, activeFile, paths);
    setOpenFiles(next.openFiles);
    setActiveFile(next.activeFile);
  };

  const selectNote = (path: string) => {
    setFolder(parentOf(path));
    openNote(path);
  };

  const create = (name: string) => {
    const kind = naming;
    if (kind === null) {
      return;
    }
    const path = inFolder(folder, kind === 'note' && !name.endsWith('.md') ? `${name}.md` : name);
    setBusy(true);
    const made = kind === 'note' ? window.maple.vault.createNote(path) : window.maple.vault.createFolder(path);
    made.then(
      () => {
        setBusy(false);
        setNaming(null);
        setError(null);
        vault.refresh();
        if (kind === 'note') {
          setEditFile(`${VAULT_PREFIX}${path}`);
          openNote(path);
        } else {
          setMadeFolders((folders) => [...folders, path]);
        }
      },
      (err: unknown) => {
        setBusy(false);
        setError(errorText(err));
      },
    );
  };

  const trash = (path: string) => {
    setMenu(null);
    window.maple.vault.trash(path).then(
      () => {
        setError(null);
        closeTabs([`${VAULT_PREFIX}${path}`]);
        vault.refresh();
      },
      (err: unknown) => {
        setError(errorText(err));
      },
    );
  };

  const unsaved = (path: string) =>
    Object.values(drafts).some((tabDrafts) => Object.hasOwn(tabDrafts, `${VAULT_PREFIX}${path}`));

  const fail = (err: unknown) => {
    setError(errorText(err));
  };

  const startRename = (path: string) => {
    setMenu(null);
    if (unsaved(path)) {
      setError('renaming note: save or discard your edits first');
      return;
    }
    setNaming(null);
    setRenaming(path);
  };

  const follow = ({ from, to }: VaultMove) => {
    const old = `${VAULT_PREFIX}${from}`;
    const next = `${VAULT_PREFIX}${to}`;
    const file = (path: string | null) => (path === null ? null : movedPath(path, old, next));
    setOpenFiles((files) => files.map((path) => movedPath(path, old, next)));
    setActiveFile(file);
    setEditFile(file);
    setMadeFolders((folders) => folders.map((made) => movedPath(made, from, to)));
    setFolder((current) => movedPath(current, from, to));
  };

  if (applied !== moves.length) {
    setApplied(moves.length);
    moves.slice(applied).forEach(follow);
  }

  const renamed = (from: string, to: string) => {
    moveVault(from, to);
    vault.refresh();
  };

  const move = (folder: string) => {
    const item = dragged;
    setDragged(null);
    if (item === null || parentOf(item.path) === folder) {
      return;
    }
    const from = item.path;
    const to = inFolder(folder, from.slice(from.lastIndexOf('/') + 1));
    const moved = item.dir ? window.maple.vault.renameFolder(from, to) : window.maple.vault.rename(from, to);
    moved.then(() => {
      renamed(from, to);
      setError(null);
    }, fail);
  };

  const drag = {
    start: (path: string, dir: boolean) => {
      const inside = (key: string) => key.startsWith(`${VAULT_PREFIX}${path}/`);
      if (dir && Object.values(drafts).some((tabDrafts) => Object.keys(tabDrafts).some(inside))) {
        setError('moving folder: save or discard the edits inside it first');
        return false;
      }
      if (!dir && unsaved(path)) {
        setError('moving note: save or discard your edits first');
        return false;
      }
      setDragged({ path, dir });
      return true;
    },
    end: () => {
      setDragged(null);
    },
    drop: move,
  };

  const rename = (from: string, name: string) => {
    const to = inFolder(parentOf(from), name.endsWith('.md') ? name : `${name}.md`);
    if (to === from) {
      setRenaming(null);
      return;
    }
    setBusy(true);
    window.maple.vault.rename(from, to).then(
      () => {
        setBusy(false);
        setRenaming(null);
        setError(null);
        renamed(from, to);
      },
      (err: unknown) => {
        setBusy(false);
        fail(err);
      },
    );
  };

  const duplicate = (path: string) => {
    setMenu(null);
    window.maple.vault.duplicate(path).then((copy) => {
      setError(null);
      vault.refresh();
      openNote(copy);
    }, fail);
  };

  const copyPath = (path: string) => {
    setMenu(null);
    navigator.clipboard.writeText(path).then(() => {
      setError(null);
    }, fail);
  };

  const openInObsidian = (path: string) => {
    setMenu(null);
    window.maple.vault.openInObsidian(path).then(() => {
      setError(null);
    }, fail);
  };

  const activeNote = activeFile?.startsWith(VAULT_PREFIX) ? activeFile.slice(VAULT_PREFIX.length) : null;

  const onTreeKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget || activeNote === null) {
      return;
    }
    if (e.key === 'F2') {
      e.preventDefault();
      startRename(activeNote);
    } else if (e.key === 'Delete') {
      e.preventDefault();
      if (unsaved(activeNote)) {
        setError('trashing note: save or discard your edits first');
      } else {
        trash(activeNote);
      }
    }
  };

  const nameBox =
    naming === null
      ? undefined
      : {
          folder,
          box: (
            <NameBox
              key={naming}
              label={naming === 'note' ? 'New note name' : 'New folder name'}
              placeholder={`${naming === 'note' ? 'Note' : 'Folder'} name in ${folder === '' ? 'the vault root' : folder}`}
              busy={busy}
              onSubmit={create}
              onCancel={() => {
                setNaming(null);
              }}
            />
          ),
        };

  return (
    <div ref={body} className={styles.tab} data-testid="vault-tab">
      <div
        className={styles.left}
        style={{ width: left.size }}
        data-testid="tree-slot"
        tabIndex={-1}
        onKeyDown={onTreeKey}
      >
        <div className={styles.heading}>
          {vaultDir !== null && (
            <h2
              className={[styles.vaultName, overRoot ? styles.over : ''].filter(Boolean).join(' ')}
              title={vaultDir}
              onDragOver={(e) => {
                if (dragged !== null) {
                  e.preventDefault();
                  setOverRoot(true);
                }
              }}
              onDragLeave={() => {
                setOverRoot(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setOverRoot(false);
                move('');
              }}
            >
              {folderName(vaultDir)}
            </h2>
          )}
          <div className={styles.actions}>
            <Button
              label="+ Note"
              onClick={() => {
                setRenaming(null);
                setNaming('note');
              }}
            />
            <Button
              label="+ Folder"
              onClick={() => {
                setRenaming(null);
                setNaming('folder');
              }}
            />
          </div>
        </div>
        <div className={styles.target}>
          <span>{`New items go in ${folder === '' ? 'the vault root' : folder}`}</span>
          {folder !== '' && (
            <Button
              label="Use vault root"
              onClick={() => {
                setFolder('');
              }}
            />
          )}
        </div>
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
        <FileTree
          nodes={buildTree([...vault.notes.map((note) => note.path), ...madeFolders.map((f) => `${f}/`)], [], false)}
          selected={activeNote}
          onSelect={selectNote}
          onSelectFolder={setFolder}
          onFileMenu={(path, x, y) => {
            setMenu({ path, x, y });
          }}
          nameBox={nameBox}
          renaming={
            renaming === null
              ? undefined
              : {
                  path: renaming,
                  box: (
                    <NameBox
                      label={`New name for ${renaming}`}
                      placeholder="Note name"
                      initial={renaming.slice(renaming.lastIndexOf('/') + 1).replace(/\.md$/, '')}
                      busy={busy}
                      onSubmit={(name) => {
                        rename(renaming, name);
                      }}
                      onCancel={() => {
                        setRenaming(null);
                      }}
                    />
                  ),
                }
          }
          targetFolder={folder}
          drag={drag}
          collapsedByDefault
        />
        {menu !== null && (
          <NoteMenu
            x={menu.x}
            y={menu.y}
            unsaved={unsaved(menu.path)}
            onRename={() => {
              startRename(menu.path);
            }}
            onDuplicate={() => {
              duplicate(menu.path);
            }}
            onCopyPath={() => {
              copyPath(menu.path);
            }}
            onOpenInObsidian={() => {
              openInObsidian(menu.path);
            }}
            onTrash={() => {
              trash(menu.path);
            }}
            onDismiss={() => {
              setMenu(null);
            }}
          />
        )}
      </div>
      <SplitHandle drag={left} axis="x" label="Resize file tree" />
      <div className={styles.middle}>
        <FileViewer
          tabId={tab.id}
          openFiles={openFiles}
          activeFile={activeFile}
          onActivate={setActiveFile}
          onCloseFiles={closeTabs}
          prBody={null}
          canComment={false}
          prFetchedAt={null}
          line={null}
          editFile={editFile}
        />
      </div>
      <SplitHandle drag={right} axis="x" label="Resize Claude pane" />
      <div className={styles.right} style={{ width: `${String(right.size)}%` }} data-testid="claude-slot">
        <ClaudePane tabId={tab.id} actions={[]} />
      </div>
    </div>
  );
}
