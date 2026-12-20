import { app, dialog, Menu, shell, type MenuItemConstructorOptions } from 'electron';
import { logsDir } from '@main/app/log/log';
import { aboutDetail, readBuildInfo } from '@main/app/buildInfo';
import type { ZoomChange } from './zoom/zoom';

const NOTIFICATIONS_ID = 'notifications';

let notificationsOn = false;

export function setAppMenu(
  reloadConfig: () => Promise<unknown>,
  setNotifications: (on: boolean) => Promise<void>,
  setZoom: (change: ZoomChange) => Promise<void>,
  reportBug: () => void,
  showShortcuts: () => void,
  mergeMain: (() => void) | null = null,
  dictation: MenuItemConstructorOptions[] = [],
  openSettings: () => void = () => undefined,
): void {
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      {
        label: 'File',
        submenu: [
          { label: 'Reload config', accelerator: 'Ctrl+Shift+R', click: () => void reloadConfig() },
          ...(mergeMain === null ? [] : [{ label: 'Merge main into Vibemode', click: mergeMain }]),
          { type: 'separator' },
          { role: 'quit' },
        ],
      },
      { role: 'editMenu' },
      {
        label: 'View',
        submenu: [
          { role: 'reload' },
          { role: 'toggleDevTools' },
          { type: 'separator' },
          { label: 'Actual Size', accelerator: 'CommandOrControl+0', click: () => void setZoom('reset') },
          { label: 'Zoom In', accelerator: 'CommandOrControl+Plus', click: () => void setZoom('in') },
          { label: 'Zoom Out', accelerator: 'CommandOrControl+-', click: () => void setZoom('out') },
          { type: 'separator' },
          { role: 'togglefullscreen' },
        ],
      },
      {
        label: 'Settings',
        submenu: [
          { label: 'Edit settings…', accelerator: 'CommandOrControl+,', click: openSettings },
          { type: 'separator' },
          {
            id: NOTIFICATIONS_ID,
            label: 'Desktop notifications',
            type: 'checkbox',
            checked: notificationsOn,
            click: (item) => void setNotifications(item.checked),
          },
        ],
      },
      { label: 'Dictation', submenu: dictation },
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

export function checkNotifications(on: boolean): void {
  notificationsOn = on;
  const item = Menu.getApplicationMenu()?.getMenuItemById(NOTIFICATIONS_ID);
  if (item) {
    item.checked = on;
  }
}
