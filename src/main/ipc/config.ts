import { authorizeChange } from '@main/app/config/authorizeChange';
import { currentConfig, reloadConfig } from '@main/app/config/configCache';
import { pathChoices } from '@main/app/config/pathChoices';
import { pickPath } from '@main/app/config/pickPath';
import { saveConfig } from '@main/app/config/saveConfig';
import { shownConfig } from '@main/app/config/shownConfig';
import { appLogger } from '@main/app/log/log';
import { setAppMenu } from '@main/app/window/menu';
import { execInput } from '@main/util/execInput';
import { anchorholdFailure } from '@main/vault/anchorhold/anchorholdFailure';
import { readAnchorholdSettings, saveAnchorholdSettings } from '@main/vault/anchorhold/settings/anchorholdSettings';
import { reloadVaults } from '@main/vault/anchorhold/vaultCatalog';
import { errorText } from '@shared/errors/errorText';
import { z } from 'zod';
import type { IpcDeps } from './index';
import { emit } from './emit';
import { handle } from './handle';

const REINDEX_TIMEOUT_MS = 30 * 60_000;

export function registerConfig(deps: IpcDeps): void {
  void reloadConfig();
  const toggleDictation = () => {
    emit(deps.window(), 'dictation', 'onToggle');
  };
  const buildMenu = () => {
    setAppMenu({
      reloadConfig: reload,
      openSettings: () => {
        emit(deps.window(), 'config', 'onSettingsRequested');
      },
      openProjects: () => {
        emit(deps.window(), 'config', 'onProjectsRequested');
      },
      setZoom: deps.setZoom,
      reportBug: () => {
        emit(deps.window(), 'app', 'onReportRequested');
      },
      showShortcuts: () => {
        emit(deps.window(), 'app', 'onShortcutsRequested');
      },
      dictation: deps.dictation.menu(toggleDictation),
    });
  };
  const reload = async () => {
    const result = await reloadConfig();
    await deps.configLoaded(result.data);
    buildMenu();
    emit(deps.window(), 'config', 'onChanged', result);
    emit(deps.window(), 'dictation', 'onSettings', deps.dictation.settings());
    return result;
  };
  const refreshVaults = async () => {
    await reloadVaults().catch((err: unknown) => {
      appLogger.warn('vault', 'failed', { operation: 'reloadVaults', error: errorText(err) });
    });
    deps.vaultsChanged();
  };
  const reindex = async () => {
    const result = await execInput('anchorhold')(['index', '--quiet'], null, REINDEX_TIMEOUT_MS);
    if (result.code !== 0) {
      const error = anchorholdFailure('index', result, (last) => last ?? `exit code ${String(result.code)}`);
      appLogger.warn('vault', 'failed', { operation: 'reindex', error });
    }
    await refreshVaults();
  };
  handle('config', 'get', z.tuple([]), () => currentConfig() ?? reloadConfig());
  handle('config', 'reload', z.tuple([]), reload);
  handle('config', 'raw', z.tuple([]), () => shownConfig(deps.notificationsChoice()));
  handle('config', 'pathChoices', z.tuple([z.string().max(4096)]), (text) => pathChoices(text));
  handle('config', 'pickPath', z.tuple([z.enum(['file', 'folder']), z.string().max(4096)]), (kind, start) =>
    pickPath(deps.window(), kind, start),
  );
  handle('config', 'save', z.tuple([z.record(z.string(), z.unknown())]), async (raw) => {
    const error = await saveConfig(raw, authorizeChange);
    if (error !== null) {
      return error;
    }
    if (typeof raw.notifications === 'boolean') {
      await deps.setNotifications(raw.notifications);
    }
    await reload();
    return null;
  });
  handle('config', 'anchorhold', z.tuple([]), () => readAnchorholdSettings());
  handle('config', 'saveAnchorhold', z.tuple([z.record(z.string(), z.unknown())]), async (raw) => {
    const saved = await saveAnchorholdSettings(raw, authorizeChange);
    if (saved.error === null) {
      await refreshVaults();
      if (saved.reindex) {
        void reindex();
      }
    }
    return saved;
  });
  buildMenu();
  deps.dictation.onChanged(buildMenu);
}
