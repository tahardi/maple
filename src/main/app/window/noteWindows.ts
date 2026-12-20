import { BrowserWindow } from 'electron';
import { pathToFileURL } from 'node:url';
import { reloadOnCrash } from './reloadOnCrash';
import { lockDown, webPreferences } from './security';

export type NoteWindows = {
  open: (path: string) => void;
  all: () => BrowserWindow[];
};

type Page = {
  preload: string;
  packaged: boolean;
  rendererUrl: string | undefined;
  indexFile: string;
  zoomLevel: () => number;
};

export function noteTitle(path: string): string {
  return path
    .slice(path.lastIndexOf('/') + 1)
    .replace(/\.md$/, '')
    .concat(' — Maple');
}

export function noteWindows(page: Page): NoteWindows {
  const windows = new Map<string, BrowserWindow>();

  const open = (path: string) => {
    const existing = windows.get(path);
    if (existing !== undefined && !existing.isDestroyed()) {
      if (existing.isMinimized()) {
        existing.restore();
      }
      existing.focus();
      return;
    }
    const win = new BrowserWindow({
      width: 760,
      height: 960,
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
    win.on('closed', () => {
      if (windows.get(path) === win) {
        windows.delete(path);
      }
    });
    const hash = `note=${encodeURIComponent(path)}`;
    void (page.rendererUrl === undefined
      ? win.loadFile(page.indexFile, { hash })
      : win.loadURL(`${page.rendererUrl}#${hash}`));
  };

  return { open, all: () => [...windows.values()].filter((win) => !win.isDestroyed()) };
}
