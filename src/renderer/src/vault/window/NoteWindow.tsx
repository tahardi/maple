import { useEffect } from 'react';
import { VAULT_PREFIX } from '@renderer/card/vault/VaultSwitch';
import { FileViewer } from '@renderer/card/viewer/FileViewer';
import { useMaple } from '@renderer/store';
import { useWindowNotes } from './useWindowNotes';
import styles from './NoteWindow.module.css';

export const NOTE_WINDOW_TAB = 'note-window';

export function NoteWindow({ first }: { first: string | null }) {
  const notes = useWindowNotes(first);

  useEffect(() => {
    const saveDrafts = () => {
      const drafts = useMaple.getState().drafts[NOTE_WINDOW_TAB] ?? {};
      Object.entries(drafts).forEach(([file, draft]) => {
        void window.maple.vault.write(file.slice(VAULT_PREFIX.length), draft.text);
      });
    };
    window.addEventListener('beforeunload', saveDrafts);
    return () => {
      window.removeEventListener('beforeunload', saveDrafts);
    };
  }, []);

  return (
    <div className={styles.window}>
      {notes.openFiles.length === 0 ? (
        <p className={styles.empty}>Right-click a note on the Vaults page and pick Open in notes window.</p>
      ) : (
        <FileViewer
          tabId={NOTE_WINDOW_TAB}
          openFiles={notes.openFiles}
          activeFile={notes.activeFile}
          onActivate={notes.activate}
          onCloseFiles={notes.close}
          prBody={null}
          canComment={false}
          prFetchedAt={null}
          line={null}
        />
      )}
    </div>
  );
}
