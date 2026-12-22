import { app, dialog, Menu, shell, type MenuItemConstructorOptions } from 'electron';
import { logsDir } from '@main/app/log/log';
import { aboutDetail, readBuildInfo } from '@main/app/buildInfo';
import type { ZoomChange } from './zoom/zoom';

export type MenuActions = {
  reloadConfig: () => Promise<unknown>;
  openSettings: () => void;
  openProjects: () => void;
  setZoom: (change: ZoomChange) => Promise<void>;
  reportBug: () => void;
  showShortcuts: () => void;
  dictation: MenuItemConstructorOptions[];
};

export function setAppMenu(actions: MenuActions): void {
  const { reloadConfig, openSettings, openProjects, setZoom, reportBug, showShortcuts, dictation } = actions;
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: 'File',
        submenu: [
          { label: 'Settings…', accelerator: 'CommandOrControl+,', click: openSettings },
          { label: 'Projects…', click: openProjects },
          { label: 'Reload config', accelerator: 'Ctrl+Shift+R', click: () => void reloadConfig() },
          { type: 'separator' },
          { role: 'quit' },
        ],
      },
      {
        label: 'Edit',
        submenu: [
          { role: 'undo' },
          { role: 'redo' },
          { type: 'separator' },
          { role: 'cut' },
          { role: 'copy' },
          { role: 'paste' },
          { role: 'delete' },
          { type: 'separator' },
          { role: 'selectAll' },
          { type: 'separator' },
          { label: 'Dictation', submenu: dictation },
        ],
      },
      {
        label: 'View',
        submenu: [
          { role: 'reload' },
          { role: 'toggleDevTools' },
          { type: 'separator' },
          { label: 'Actual size', accelerator: 'CommandOrControl+0', click: () => void setZoom('reset') },
          { label: 'Zoom in', accelerator: 'CommandOrControl+Plus', click: () => void setZoom('in') },
          { label: 'Zoom out', accelerator: 'CommandOrControl+-', click: () => void setZoom('out') },
          { type: 'separator' },
          { role: 'togglefullscreen' },
        ],
      },
      { role: 'windowMenu' },
      {
        label: 'Help',
        submenu: [
          { label: 'Keyboard shortcuts', click: showShortcuts },
          { label: 'Report a bug…', click: reportBug },
          { label: 'Open logs', click: () => void shell.openPath(logsDir()) },
          { label: 'About Maple', click: () => void showAbout() },
        ],
      },
    ]),
  );
}

async function showAbout(): Promise<void> {
  const detail = aboutDetail(app.getVersion(), await readBuildInfo(import.meta.dirname));
  await dialog.showMessageBox({ type: 'info', title: 'About Maple', message: 'Maple', detail });
}
