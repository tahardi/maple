import { BrowserWindow } from 'electron';
import { pathToFileURL } from 'node:url';
import { reloadOnCrash } from '../reloadOnCrash';
import { lockDown, webPreferences } from '../security';
import { onScreen } from './onScreen';
import type { SavedNoteWindow, WindowBounds } from './savedNoteWindow';

export const SAVE_BOUNDS_MS = 500;

export type NoteWindows = {
  open: (path: string, bounds?: WindowBounds) => void;
  all: () => BrowserWindow[];
};

type Page = {
  preload: string;
  packaged: boolean;
  rendererUrl: string | undefined;
  indexFile: string;
  zoomLevel: () => number;
  workAreas: () => WindowBounds[];
  quitting: () => boolean;
  save: (windows: SavedNoteWindow[]) => void;
};

export function noteTitle(path: string): string {
  const slash = path.lastIndexOf('/');
  const name = path.slice(slash + 1).replace(/\.md$/, '');
  return slash === -1 ? `${name} — Maple` : `${name} · ${path.slice(0, slash)} — Maple`;
}

export function noteWindows(page: Page): NoteWindows {
  const windows = new Map<string, BrowserWindow>();
  let timer: ReturnType<typeof setTimeout> | null = null;

  const persist = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    page.save(
      [...windows].filter(([, win]) => !win.isDestroyed()).map(([path, win]) => ({ path, bounds: win.getBounds() })),
    );
  };

  const persistSoon = () => {
    if (timer !== null) {
      clearTimeout(timer);
    }
    timer = setTimeout(persist, SAVE_BOUNDS_MS);
  };

  const place = (bounds: WindowBounds | undefined) => {
    if (bounds === undefined) {
      return { width: 760, height: 960 };
    }
    return onScreen(bounds, page.workAreas()) ? bounds : { width: bounds.width, height: bounds.height };
  };

  const open = (path: string, bounds?: WindowBounds) => {
    const existing = windows.get(path);
    if (existing !== undefined && !existing.isDestroyed()) {
      if (existing.isMinimized()) {
        existing.restore();
      }
      existing.focus();
      return;
    }
    const win = new BrowserWindow({
      ...place(bounds),
      title: noteTitle(path),
      autoHideMenuBar: true,
      webPreferences: webPreferences(page.preload, page.packaged),
    });
    windows.set(path, win);
    lockDown(win.webContents, page.rendererUrl ?? pathToFileURL(page.indexFile).href);
    reloadOnCrash(win.webContents);
    win.on('page-title-updated', (event) => {
      event.preventDefault();
    });
    win.webContents.on('did-finish-load', () => {
      win.webContents.setZoomLevel(page.zoomLevel());
    });
    win.on('move', persistSoon);
    win.on('resize', persistSoon);
    win.on('close', () => {
      if (page.quitting() && timer !== null) {
        persist();
      }
    });
    win.on('closed', () => {
      if (windows.get(path) !== win || page.quitting()) {
        return;
      }
      windows.delete(path);
      persist();
    });
    persist();
    const hash = `note=${encodeURIComponent(path)}`;
    void (page.rendererUrl === undefined
      ? win.loadFile(page.indexFile, { hash })
      : win.loadURL(`${page.rendererUrl}#${hash}`));
  };

  return { open, all: () => [...windows.values()].filter((win) => !win.isDestroyed()) };
}
