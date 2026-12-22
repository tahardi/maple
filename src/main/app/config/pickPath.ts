import { isAbsolute } from 'node:path';
import { dialog, type BrowserWindow, type OpenDialogOptions } from 'electron';
import { expandHome } from './config';
import { tildePath } from './pathChoices';

export async function pickPath(
  window: BrowserWindow | null,
  kind: 'file' | 'folder',
  start: string,
): Promise<string | null> {
  const from = expandHome(start.trim());
  const options: OpenDialogOptions = {
    defaultPath: isAbsolute(from) ? from : undefined,
    properties: [kind === 'file' ? 'openFile' : 'openDirectory', 'showHiddenFiles'],
  };
  const result = window === null ? await dialog.showOpenDialog(options) : await dialog.showOpenDialog(window, options);
  const path = result.filePaths.at(0);
  return result.canceled || path === undefined ? null : tildePath(path);
}
