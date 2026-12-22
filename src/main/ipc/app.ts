import { app } from 'electron';
import { dotSchema } from '@main/app/state/dotSchema';
import { z } from 'zod';
import type { VibePhase } from '@shared/types/app/vibePhase';
import { errorText } from '@shared/errors/errorText';
import type { IpcDeps } from './index';
import { emit } from './emit';
import { projectKeyArg, tabIdArg } from './args';
import { handle } from './handle';
import { on } from './on';

export function registerApp({
  setNotifications,
  warnings,
  xenaStatus,
  setLastProject,
  lastProject,
  setSeen,
  seen,
  sessions,
  status,
  window,
  channel,
  switchChannel,
  vibeMoves,
  restartIntoVibe,
  vibeBehind,
  mergeMain,
  releaseBehind,
  updateRelease,
}: IpcDeps): void {
  let confirmed = false;
  handle('app', 'setNotifications', z.tuple([z.boolean()]), (on) => setNotifications(on));
  handle('app', 'warnings', z.tuple([]), () => warnings());
  handle('app', 'xenaStatus', z.tuple([]), () => xenaStatus());
  handle('app', 'setLastProject', z.tuple([projectKeyArg]), (key) => setLastProject(key));
  handle('app', 'lastProject', z.tuple([]), () => lastProject());
  handle('app', 'setSeen', z.tuple([z.record(tabIdArg, dotSchema)]), (map) => setSeen(map));
  handle('app', 'seen', z.tuple([]), () => seen());
  handle('app', 'kept', z.tuple([]), () => sessions.keptTabs());
  handle('app', 'discardKept', z.tuple([tabIdArg]), (tabId) => {
    sessions.discardKept(tabId);
  });
  handle('app', 'channel', z.tuple([]), () => channel());
  handle('app', 'switchChannel', z.tuple([z.enum(['release', 'vibe'])]), async (to) => {
    await switchChannel(to);
    confirmed = true;
    app.quit();
  });
  handle('app', 'vibeMoves', z.tuple([]), () => vibeMoves());
  let phase: VibePhase = 'idle';
  const setPhase = (p: VibePhase): void => {
    phase = p;
    emit(window(), 'app', 'onVibePhase', p);
  };
  let restarting: Promise<void> | null = null;
  const restart = (): Promise<void> => {
    if (restartIntoVibe === null) {
      return Promise.reject(new Error('restarting into vibe: this Maple is not a vibe build'));
    }
    if (restarting !== null) {
      return restarting;
    }
    setPhase('restarting');
    restarting = restartIntoVibe().then(
      () => {
        confirmed = true;
        app.quit();
      },
      (err: unknown) => {
        restarting = null;
        setPhase('idle');
        emit(window(), 'app', 'onVibeRestartFailed', errorText(err));
        throw err;
      },
    );
    return restarting;
  };
  handle('app', 'restartIntoVibe', z.tuple([]), restart);
  handle('app', 'vibeBehind', z.tuple([]), () => vibeBehind());
  handle('app', 'mergeMain', z.tuple([]), async () => {
    if (mergeMain === null) {
      throw new Error('merging main into vibe: this Maple is not a vibe build');
    }
    await mergeMain(restart, () => {
      if (phase === 'merging') {
        setPhase('idle');
      }
    });
    setPhase('merging');
  });
  handle('app', 'vibePhase', z.tuple([]), () => phase);
  handle('app', 'releaseBehind', z.tuple([]), () => releaseBehind());
  handle('app', 'updateRelease', z.tuple([]), async () => {
    if (updateRelease === null) {
      throw new Error('updating Maple: this Maple is not a release build');
    }
    await updateRelease();
    confirmed = true;
    app.quit();
  });
  on('app', 'confirmQuit', z.tuple([]), () => {
    confirmed = true;
    app.quit();
  });
  app.on('before-quit', (event) => {
    const working = status
      .statuses()
      .filter((s) => s.dot === 'working')
      .flatMap((s) => sessions.get(s.tabId)?.cardKey ?? []);
    if (confirmed || working.length === 0) {
      return;
    }
    event.preventDefault();
    emit(window(), 'app', 'onQuitRequested', working);
  });
}
