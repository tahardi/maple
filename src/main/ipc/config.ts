import { currentConfig, reloadConfig } from '@main/app/config/configCache';
import { setAppMenu } from '@main/app/window/menu';
import { readRawConfig, saveConfig } from '@main/app/config/saveConfig';
import { polkitAuthorize } from '@main/app/config/polkitAuthorize';
import { pathChoices } from '@main/app/config/pathChoices';
import { pickPath } from '@main/app/config/pickPath';
import { appLogger } from '@main/app/log/log';
import { reloadVaults } from '@main/vault/anchorhold/vaultCatalog';
import { anchorholdExec } from '@main/vault/anchorhold/settings/anchorholdExec';
import { readAnchorholdSettings, saveAnchorholdSettings } from '@main/vault/anchorhold/settings/anchorholdSettings';
import { errorText } from '@shared/errors/errorText';

const INDEX_TIMEOUT_MS = 30 * 60_000;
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
  handle('config', 'get', z.tuple([]), () => currentConfig() ?? reloadConfig());
  handle('config', 'reload', z.tuple([]), reload);
  handle('config', 'raw', z.tuple([]), () => readRawConfig());
  const refreshVaults = async () => {
    await reloadVaults().catch((err: unknown) => {
      appLogger.warn('vault', 'failed', { operation: 'reloadVaults', error: errorText(err) });
    });
    emit(deps.window(), 'vault', 'onChanged');
  };
  const reindex = async () => {
    appLogger.info('vault', 'reindexing after settings change');
    const result = await anchorholdExec(['index', '--quiet'], null, INDEX_TIMEOUT_MS);
    if (result.code !== 0) {
      appLogger.warn('vault', 'failed', { operation: 'reindex', error: result.stderr.trim() });
    }
    await refreshVaults();
  };
  handle('config', 'anchorhold', z.tuple([]), () => readAnchorholdSettings());
  handle('config', 'saveAnchorhold', z.tuple([z.record(z.string(), z.unknown())]), async (raw) => {
    const saved = await saveAnchorholdSettings(raw, polkitAuthorize);
    if (saved.error === null) {
      await refreshVaults();
      if (saved.reindex) {
        void reindex();
      }
    }
    return saved;
  });
  handle('config', 'pathChoices', z.tuple([z.string().max(4096)]), (text) => pathChoices(text));
  handle('config', 'pickPath', z.tuple([z.enum(['file', 'folder']), z.string().max(4096)]), (kind, start) =>
    pickPath(deps.window(), kind, start),
  );
  handle('config', 'save', z.tuple([z.record(z.string(), z.unknown())]), async (raw) => {
    const error = await saveConfig(raw, polkitAuthorize);
    if (error === null) {
      if (typeof raw.notifications === 'boolean') {
        await deps.setNotifications(raw.notifications);
      }
      await reload();
    }
    return error;
  });
  buildMenu();
  deps.dictation.onChanged(buildMenu);
}
