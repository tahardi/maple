import { Editor } from '@monaco-editor/react';
import '@renderer/card/viewer/editor/monacoSetup';
import { isSaveKey } from '@renderer/card/viewer/draft/isSaveKey';
import { Notice } from '@renderer/shell/blocks/Notice';
import type { NoteFileStatus } from './noteFileStatus';
import { useNoteFile } from './useNoteFile';
import styles from './NoteWindow.module.css';

const STATUS_TEXT: Record<NoteFileStatus, string> = {
  loading: 'Opening…',
  saved: 'Saved',
  unsaved: 'Unsaved',
  saving: 'Saving…',
};

const OPTIONS = {
  wordWrap: 'on',
  minimap: { enabled: false },
  lineNumbers: 'off',
  folding: false,
  glyphMargin: false,
  lineDecorationsWidth: 16,
  renderLineHighlight: 'none',
  scrollBeyondLastLine: false,
  fontSize: 15,
  lineHeight: 24,
  padding: { top: 16, bottom: 16 },
} as const;

export function NoteWindow({ path }: { path: string }) {
  const { text, status, error, edit, flush } = useNoteFile(path);
  const slash = path.lastIndexOf('/');
  const name = path.slice(slash + 1).replace(/\.md$/, '');
  const folder = slash === -1 ? '' : path.slice(0, slash).replaceAll('/', ' / ');

  return (
    <div
      className={styles.window}
      onKeyDown={(e) => {
        if (isSaveKey(e)) {
          flush();
        }
      }}
    >
      <header className={styles.header}>
        <div className={styles.title}>
          <h1 className={styles.name}>{name}</h1>
          {folder !== '' && <span className={styles.folder}>{folder}</span>}
        </div>
        <span className={styles.status} role="status" data-status={status}>
          {STATUS_TEXT[status]}
        </span>
      </header>
      {error !== null && <Notice tone="danger">{error}</Notice>}
      {text !== null && (
        <div className={styles.editor}>
          <Editor
            value={text}
            language="markdown"
            theme="vs-dark"
            height="100%"
            options={OPTIONS}
            onChange={(next) => {
              edit(next ?? '');
            }}
          />
        </div>
      )}
    </div>
  );
}
