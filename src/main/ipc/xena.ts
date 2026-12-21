import { z } from 'zod';
import { authorizeChange } from '@main/app/config/authorizeChange';
import { readXenaSettings, saveXenaSettings } from '@main/xena/xenaSettings';
import { checkXenaVm, runXenaVm, xenaRelease } from '@main/xena/xenaVm';
import { XENA_ACTIONS } from '@shared/types/xena/xenaAction';
import { XENA_FILES } from '@shared/types/xena/xenaFile';
import { handle } from './handle';

export function registerXena(): void {
  handle('xena', 'settings', z.tuple([]), () => readXenaSettings());
  handle('xena', 'saveSettings', z.tuple([z.enum(XENA_FILES), z.record(z.string(), z.unknown())]), (file, settings) =>
    saveXenaSettings(file, settings, authorizeChange),
  );
  handle('xena', 'check', z.tuple([]), () => checkXenaVm());
  handle('xena', 'release', z.tuple([]), () => xenaRelease());
  handle('xena', 'run', z.tuple([z.enum(XENA_ACTIONS)]), (action) => runXenaVm(action));
}
