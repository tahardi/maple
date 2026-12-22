import { BrowserWindow } from 'electron';
import { pathToFileURL } from 'node:url';
import { reloadOnCrash } from '../reloadOnCrash';
import { lockDown, webPreferences } from '../security';
import { onScreen } from './onScreen';
import type { WindowBounds } from './savedNoteWindow';
import type { ZoomChange } from '../zoom/zoom';
import { zoomKey } from '../zoom/zoomKey';

export const SAVE_BOUNDS_MS = 500;

export const NOTE_WINDOW_TITLE = 'Notes — Maple';

export type NoteWindow = {
  open: (path: string) => void;
  restore: (bounds: WindowBounds) => void;
  current: () => BrowserWindow | null;
};

type Page = {
  preload: string;
  packaged: boolean;
  rendererUrl: string | undefined;
  indexFile: string;
  zoomLevel: () => number;
  workAreas: () => WindowBounds[];
  quitting: () => boolean;
  save: (bounds: WindowBounds | null) => void;
  addNote: (win: BrowserWindow, path: string) => void;
  zoom: (change: ZoomChange) => void;
};

export function noteWindow(page: Page): NoteWindow {
  let win: BrowserWindow | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const persist = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (win !== null && !win.isDestroyed()) {
      page.save(win.getBounds());
    }
  };

  const persistSoon = () => {
    if (timer !== null) {
      clearTimeout(timer);
    }
    timer = setTimeout(persist, SAVE_BOUNDS_MS);
  };

  const place = (bounds: WindowBounds | undefined) => {
    if (bounds === undefined) {
      return { width: 900, height: 1000 };
    }
    return onScreen(bounds, page.workAreas()) ? bounds : { width: bounds.width, height: bounds.height };
  };

  const create = (hash: string, bounds?: WindowBounds) => {
    const made = new BrowserWindow({
      ...place(bounds),
      title: NOTE_WINDOW_TITLE,
      autoHideMenuBar: true,
      webPreferences: webPreferences(page.preload, page.packaged),
    });
    win = made;
    lockDown(made.webContents, page.rendererUrl ?? pathToFileURL(page.indexFile).href);
    reloadOnCrash(made.webContents);
    made.on('page-title-updated', (event) => {
      event.preventDefault();
    });
    made.webContents.on('did-finish-load', () => {
      made.webContents.setZoomLevel(page.zoomLevel());
    });
    made.webContents.on('before-input-event', (event, input) => {
      const change = zoomKey(input);
      if (change) {
        event.preventDefault();
        page.zoom(change);
      }
    });
    made.on('move', persistSoon);
    made.on('resize', persistSoon);
    made.on('close', () => {
      if (page.quitting() && timer !== null) {
        persist();
      }
    });
    made.on('closed', () => {
      if (win !== made) {
        return;
      }
      win = null;
      if (!page.quitting()) {
        if (timer !== null) {
          clearTimeout(timer);
          timer = null;
        }
        page.save(null);
      }
    });
    persist();
    void (page.rendererUrl === undefined
      ? made.loadFile(page.indexFile, { hash })
      : made.loadURL(`${page.rendererUrl}#${hash}`));
  };

  const open = (path: string) => {
    if (win !== null && !win.isDestroyed()) {
      page.addNote(win, path);
      if (win.isMinimized()) {
        win.restore();
      }
      win.focus();
      return;
    }
    create(`note=${encodeURIComponent(path)}`);
  };

  const restore = (bounds: WindowBounds) => {
    if (win === null) {
      create('notes', bounds);
    }
  };

  return { open, restore, current: () => (win !== null && !win.isDestroyed() ? win : null) };
}
