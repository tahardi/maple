import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './theme.css';
import { App } from './App';
import { WindowErrorBoundary } from './shell/WindowErrorBoundary';
import { noteFromHash } from './vault/window/noteFromHash';
import { NoteWindow } from './vault/window/NoteWindow';

const root = document.getElementById('root');
if (!root) {
  throw new Error('rendering app: root element not found');
}

const note = noteFromHash(window.location.hash);

createRoot(root).render(
  <StrictMode>
    <WindowErrorBoundary
      onReload={() => {
        window.location.reload();
      }}
    >
      {note === null ? <App /> : <NoteWindow path={note} />}
    </WindowErrorBoundary>
  </StrictMode>,
);
