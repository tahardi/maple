import { currentConfig, reloadConfig } from '@main/app/config/configCache';
import { polkitAuthorize } from '@main/app/config/polkitAuthorize';
import { readRawConfig, saveConfig } from '@main/app/config/saveConfig';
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
      () => {
        emit(deps.window(), 'config', 'onSettingsRequested');
      },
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
  handle('config', 'raw', z.tuple([]), async () => {
    const result = await readRawConfig();
    const on = await deps.notificationsOn();
    if (result.raw === null || (result.raw.notifications ?? true) === on) {
      return result;
    }
    return { ...result, raw: { ...result.raw, notifications: on } };
  });
  handle('config', 'save', z.tuple([z.record(z.string(), z.unknown())]), async (raw) => {
    const error = await saveConfig(raw, polkitAuthorize);
    if (error !== null) {
      return error;
    }
    if (typeof raw.notifications === 'boolean') {
      await deps.setNotifications(raw.notifications);
    }
    await reload();
    return null;
  });
  buildMenu();
  deps.dictation.onChanged(buildMenu);
}
