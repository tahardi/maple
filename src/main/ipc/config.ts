import { currentConfig, reloadConfig } from '@main/app/config/configCache';
import { setAppMenu } from '@main/app/window/menu';
import { z } from 'zod';
import type { IpcDeps } from './index';
import { emit } from './emit';
import { handle } from './handle';

export function registerConfig(deps: IpcDeps): void {
  void reloadConfig();
  const toggleDictation = () => {
    emit(deps.window(), 'dictation', 'onToggle');
  };
  const buildMenu = () => {
    setAppMenu(
      reload,
      deps.setNotifications,
      deps.setZoom,
      () => {
        emit(deps.window(), 'app', 'onReportRequested');
      },
      () => {
        emit(deps.window(), 'app', 'onShortcutsRequested');
      },
      deps.mergeMain === null
        ? null
        : () => {
            emit(deps.window(), 'app', 'onMergeMainRequested');
          },
      deps.dictation.menu(toggleDictation),
    );
  };
  const reload = async () => {
    const result = await reloadConfig();
    await deps.configLoaded(result.data);
    buildMenu();
    emit(deps.window(), 'config', 'onChanged', result);
    emit(deps.window(), 'dictation', 'onSettings', deps.dictation.settings());
    return result;
  };
  handle('config', 'get', z.tuple([]), () => currentConfig() ?? reloadConfig());
  handle('config', 'reload', z.tuple([]), reload);
  buildMenu();
  deps.dictation.onChanged(buildMenu);
}
