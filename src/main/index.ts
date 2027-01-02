import { randomUUID } from 'node:crypto';
import type { MapleConfig } from '@shared/types/config/mapleConfig';
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { app, BrowserWindow, dialog, Notification, screen } from 'electron';
import {
  configDir,
  DEFAULT_MAX_LOAD_PER_CORE,
  DEFAULT_MAX_WORKING,
  DEFAULT_MIN_FREE_MEGABYTES,
  DEFAULT_START_AT_ONCE,
  DEFAULT_START_GAP_SECONDS,
  DEFAULT_WAIT_MINUTES,
  DEFAULT_LIMIT_RETRY_MINUTES,
  DEFAULT_LIMIT_GIVE_UP_HOURS,
  loadConfig,
} from '@main/app/config/config';
import { followHookEvents } from '@main/sessions/hooks/hookEvents';
import { claimInstance } from '@main/app/instance';
import { inVm } from '@main/app/inVm';
import { hookSetup } from '@main/sessions/hooks/hookSetup';
import { defaultRunner } from '@main/app/preflight';
import { watchXenaStatus } from '@main/xena/status';
import { withVmLink } from '@main/xena/withVmLink';
import type { XenaStatus } from '@shared/types/app/xenaStatus';
import { findWorktrees } from '@main/git/findWorktrees';
import { currentBranch, headSha, originRepo } from '@main/git/repoIdentity';
import { PrPoller } from '@main/github/PrPoller';
import { registerIpc } from '@main/ipc';
import { Dictation } from '@main/dictation/Dictation';
import { whisperCli } from '@main/dictation/whisperCli';
import { notificationsDefault, projectByKey } from '@main/app/config/configCache';
import { closeNeedsConfirm } from '@main/sessions/closeNeedsConfirm';
import { recordAction, recordActions } from '@main/ipc/recordActions';
import { JiraClient } from '@main/jira/JiraClient';
import { otherAssignee } from '@main/jira/otherAssignee';
import { prepareCardWorktree } from '@main/git/cardWorktree/prepareCardWorktree';
import { prepareReviewWorktree } from '@main/git/reviewWorktree/prepareReviewWorktree';
import { findCardPr } from '@main/review/findCardPr';
import { startReview } from '@main/review/startReview';
import { tapDoneSnapshots } from '@main/vault/tapDoneSnapshots';
import { vaultWatcher } from '@main/vault/vaultWatcher';
import { currentVaults, reloadVaults, saveVaultDir } from '@main/vault/anchorhold/vaultCatalog';
import { emit } from '@main/ipc/emit';
import { jiraEnvPath, readCreds } from '@main/jira/readCreds';
import { appLogger, setLogSecrets, startLogging } from '@main/app/log/log';
import { readBuildInfo, type BuildInfo } from '@main/app/buildInfo';
import { startupTarget } from '@main/app/channel/startupTarget';
import { channelInfo, switchChannel } from '@main/app/channel/switchChannel';
import { buildVibe } from '@main/app/channel/buildVibe';
import { relaunchInto } from '@main/app/channel/relaunchInto';
import { rememberChannel } from '@main/app/channel/rememberChannel';
import { vibeBehindMain } from '@main/app/channel/vibeBehindMain';
import { vibeTarget, vibeWorktree } from '@main/app/channel/channelTargets';
import { LocalRunner } from '@main/remote/localRunner';
import { vibePaths } from '@main/vibe/vibePaths';
import { vmInstructions } from '@main/vibe/vm/vmInstructions';
import { startVmVibe } from '@main/vibe/vm/startVmVibe';
import { openVmDisplay } from '@main/vibe/vm/openVmDisplay';
import { switchToVmVibe } from '@main/vibe/vm/switchToVmVibe';
import { hostInstructions } from '@main/vibe/hostInstructions';
import { createCardWorktree } from '@main/git/cardWorktree/createCardWorktree';
import { reopenVibe } from '@main/vibe/reopenVibe';
import { restartIntoVibe } from '@main/vibe/restartIntoVibe';
import { restoreMainInstructions } from '@main/vibe/restoreMainInstructions';
import { VIBE_POLL_MS, watchVibe } from '@main/vibe/watchVibe';
import { restartWhenMerged } from '@main/vibe/restartWhenMerged';
import { MERGE_MAIN_ASK } from '@main/vibe/mergeMainAsk';
import { MERGE_MAIN } from '@shared/sessionList/mergeMain';
import { MAPLE_REPO } from '@main/vibe/vibeRepos';
import { vibeTip } from '@main/vibe/vibeTip';
import { updateRelease } from '@main/release/updateRelease';
import type { VibeMoves } from '@shared/types/app/vibeMoves';
import type { VibeBehind } from '@shared/types/app/vibeBehind';
import type { RunCommand } from '@main/app/channel/buildVibe';
import { parentEnv } from '@main/util/parentEnv';
import { logUncaught } from '@main/app/log/logUncaught';
import { askDeleteToday } from '@main/events/askDeleteToday';
import { eventLog, startEventLog } from '@main/events/eventLog';
import { prEvents } from '@main/events/PrEvents';
import { pruneLimits } from '@main/events/pruneEvents';
import { EventRecorder } from '@main/events/EventRecorder';
import { uiActionRecorder } from '@main/events/uiActions';
import { notifyTab } from '@main/app/notify/notify';
import { notifyIfNeeded, type NotifyDeps } from '@main/app/notify/notifyIfNeeded';
import { restoreTabs } from '@main/sessions/restore';
import { reloadOnCrash } from '@main/app/window/reloadOnCrash';
import { lockDown, webPreferences } from '@main/app/window/security';
import { noteWindow } from '@main/app/window/notes/noteWindow';
import { showStartupFailure } from '@main/app/startupFailure';
import { SessionManager } from '@main/sessions/SessionManager';
import { Terminals } from '@main/sessions/Terminals';
import { STATE_BACKUPS } from '@main/app/state/backupState';
import { loadState, saveState } from '@main/app/state/state';
import { vibeReady } from '@main/vibe/vibeReady';
import { ListedSessions } from '@main/sessionList/ListedSessions';
import { EMPTY_LIST, loadSessionList, type SessionListFile } from '@main/sessionList/sessionListFile';
import { loadVibeList } from '@main/sessionList/loadVibeList';
import { createStateStore } from '@main/app/state/stateStore';
import { createConfigGate } from '@main/app/config/configGate';
import { StartQueue } from '@main/sessions/StartQueue';
import { VmLoad } from '@main/sessions/VmLoad';
import { StatusEngine } from '@main/sessions/StatusEngine';
import { AutoSync } from '@main/sessions/AutoSync';
import { LimitResume } from '@main/sessions/limits/LimitResume';
import { WorktreeCleanup } from '@main/git/worktreeCleanup/WorktreeCleanup';
import { endTmux, writeTmuxConf } from '@main/sessions/tmux';
import { projectsDir, transcriptOffset } from '@main/sessions/transcripts/transcripts';
import { windowTitle } from '@main/app/window/windowTitle';
import { createZoom, type Zoom } from '@main/app/window/zoom/windowZoom';
import { zoomKey } from '@main/app/window/zoom/zoomKey';
import { fallbackRunner } from '@main/remote/fallbackRunner';
import { vmHome, type Runner } from '@main/remote/runner';
import { vmTmuxConf } from '@main/remote/vmPaths';
import { SshRunner, type ConnectHooks } from '@main/remote/sshRunner';
import { errorText } from '@shared/errors/errorText';

let mainWindow: BrowserWindow | null = null;

const KEEP_CLOSED_MS = 7 * 24 * 60 * 60 * 1000;

const runCommand: RunCommand = (cmd, args, timeoutMs) =>
  new Promise((resolve) => {
    const opts = { env: parentEnv(), timeout: timeoutMs, maxBuffer: 64 * 1024 * 1024 };
    execFile(cmd, args, opts, (err, _out, stderr) => {
      if (err === null) {
        resolve({ code: 0, stderr });
        return;
      }
      const timedOut = err.killed === true;
      resolve({
        code: typeof err.code === 'number' ? err.code : null,
        stderr: timedOut ? `${stderr}\ntiming out after ${String(timeoutMs / 1000)}s` : stderr || errorText(err),
      });
    });
  });

let quitting = false;

function createWindow(zoom: Zoom): Promise<void> {
  const window = new BrowserWindow({
    width: 1600,
    height: 1000,
    title: windowTitle(process.env, inVm()),
    webPreferences: webPreferences(join(import.meta.dirname, '../preload/index.cjs'), app.isPackaged),
  });

  mainWindow = window;
  const rendererUrl = app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL;
  const indexFile = join(import.meta.dirname, '../renderer/index.html');
  lockDown(window.webContents, rendererUrl ?? pathToFileURL(indexFile).href);
  reloadOnCrash(window.webContents);
  window.on('page-title-updated', (event) => {
    event.preventDefault();
  });
  window.webContents.on('did-finish-load', () => {
    window.webContents.setZoomLevel(zoom.level());
  });
  window.webContents.on('before-input-event', (event, input) => {
    const change = zoomKey(input);
    if (change) {
      event.preventDefault();
      void zoom.set(change);
    }
  });
  window.on('close', (event) => {
    if (!quitting && process.platform !== 'darwin') {
      event.preventDefault();
      app.quit();
    }
  });
  window.on('closed', () => {
    mainWindow = null;
  });

  return rendererUrl ? window.loadURL(rendererUrl) : window.loadFile(indexFile);
}

type Boot = {
  build: BuildInfo;
  loaded: Awaited<ReturnType<typeof loadConfig>>;
  saved: Awaited<ReturnType<typeof loadState>>;
};

async function boot(): Promise<Boot> {
  startLogging(!app.isPackaged);
  const build = await readBuildInfo(import.meta.dirname);
  appLogger.info('app', 'started', {
    version: app.getVersion(),
    sha: build.sha,
    built: build.date,
    channel: build.channel,
  });
  logUncaught();
  process.on('uncaughtException', (err) => {
    dialog.showErrorBox('A JavaScript error occurred in the main process', err.stack ?? err.message);
  });
  const loaded = await loadConfig();
  const saved = await loadState(configDir(), loaded.data?.stateBackups ?? STATE_BACKUPS);
  return { build, loaded, saved };
}

async function start({ build, loaded, saved }: Boot): Promise<Zoom> {
  const { state, warning, readOnly } = saved;
  const warnings: string[] = warning === null ? [] : [warning];
  let behindMain: VibeBehind | null = null;
  if (build.channel === 'vibe') {
    const { behind, errors } = await vibeBehindMain(defaultRunner);
    behindMain = behind;
    appLogger.info('app', 'checking vibe against main', { behind, errors });
    warnings.push(...errors);
  }
  const remote = loaded.data?.remote ?? null;
  const ssh = remote ? new SshRunner(remote, configDir()) : null;
  const runner: Runner = ssh ?? fallbackRunner();
  const home = vmHome(remote);
  const tmuxConf = vmTmuxConf(home);
  const localRunner = process.env.MAPLE_LOCAL_RUNNER === '1';
  const desktop = ssh === null && localRunner;
  const vm = inVm();
  const { hooks, eventsFile, reviewsDir, emptyEvents } = hookSetup({
    ssh: ssh !== null,
    localRunner,
    inVm: vm,
    configDir: configDir(),
    home,
  });
  const resetEvents = emptyEvents
    ? 'mkdir -p "$(dirname "$1")" && : > "$1"'
    : 'mkdir -p "$(dirname "$1")" && : >> "$1"';
  const prepareVm = async (): Promise<string | null> => {
    try {
      const made = await runner.exec(['mkdir', '-p', reviewsDir]);
      if (made.code !== 0) {
        throw new Error(`creating reviews dir: ${made.stderr.trim()}`);
      }

      const reset = await runner.exec(['sh', '-c', resetEvents, 'sh', eventsFile]);
      if (reset.code !== 0) {
        throw new Error(`resetting hook events file: ${reset.stderr.trim()}`);
      }

      await writeTmuxConf(runner, home);
      return null;
    } catch (err) {
      appLogger.warn('remote', 'failed', { operation: 'prepareVm', error: errorText(err) });
      return `preparing VM: ${errorText(err)}`;
    }
  };
  let latestXena: XenaStatus | null = null;
  const vmUnreachable = "Maple can't reach the VM: nothing answers on port 22";
  let vmLinkProblem: string | null = null;
  const xenaNow = (): XenaStatus | null => withVmLink(latestXena, vmLinkProblem, new Date().toISOString());
  const sendXena = (): void => {
    emit(
      mainWindow,
      'app',
      'onXenaStatus',
      xenaNow() ?? { red: false, reasons: [], checkedAt: new Date().toISOString() },
    );
  };
  const setVmLinkProblem = (problem: string | null): void => {
    vmLinkProblem = problem;
    sendXena();
  };
  const setVmLinkProblemUnlessUnreachable = (problem: string): void => {
    setVmLinkProblem(vmLinkProblem === vmUnreachable ? vmUnreachable : problem);
  };
  const vmHooks: ConnectHooks = {
    touch: () => {
      new Notification({ title: 'Maple', body: 'Touch your YubiKey to connect Maple to the VM' }).show();
    },
    unreachable: () => {
      appLogger.warn('remote', 'failed', { operation: 'connect', error: 'VM unreachable' });
      new Notification({ title: 'Maple', body: 'VM unreachable; reconnecting when it is back' }).show();
      setVmLinkProblem(vmUnreachable);
    },
  };
  const reconnect = async (): Promise<boolean> => {
    if (ssh === null) {
      return true;
    }

    const started = await ssh.connect(vmHooks);
    if (started) {
      await prepareVm();
    }

    return started || ssh.check();
  };
  let stopKeepAlive: () => void = () => undefined;
  let connected = ssh === null && loaded.data !== null;
  if (ssh) {
    ssh.onLink((up) => {
      if (up) {
        appLogger.info('remote', 'connected', { operation: 'link' });
        setVmLinkProblem(null);
        return;
      }

      appLogger.warn('remote', 'failed', { operation: 'link', error: 'link down' });
      if (vmLinkProblem === null) {
        setVmLinkProblem('Maple lost the VM link; reconnecting');
      }
    });
    try {
      const started = await ssh.connect(vmHooks);
      if (!started && !(await ssh.check())) {
        throw new Error('reaching the VM: nothing answers on port 22');
      }

      connected = true;
      appLogger.info('remote', 'connected', { operation: 'start', reused: !started });
    } catch (err) {
      warnings.push(`connecting to VM: ${errorText(err)}`);
      setVmLinkProblemUnlessUnreachable(`Maple can't reach the VM: ${errorText(err)}`);
      appLogger.warn('remote', 'failed', { operation: 'start', error: errorText(err) });
    }
    stopKeepAlive = ssh.keepAlive({
      ...vmHooks,
      restarted: () => {
        appLogger.info('remote', 'connected', { operation: 'keepAlive', reused: false });
        setVmLinkProblem(null);
        void prepareVm();
      },
      failed: (err) => {
        appLogger.warn('remote', 'failed', { operation: 'keepAlive', error: errorText(err) });
        setVmLinkProblem(`Maple can't reach the VM: ${errorText(err)}`);
      },
    });
  }
  const stopXena = remote
    ? watchXenaStatus(defaultRunner, (s) => {
        latestXena = s;
        sendXena();
      })
    : () => undefined;
  const vmLoad = new VmLoad({ runner });
  let stopQueue: () => void = () => undefined;
  let stopLoad: () => void = () => undefined;
  const readVaults = () =>
    reloadVaults().catch((err: unknown) => {
      appLogger.warn('vault', 'failed', { operation: 'reloadVaults', error: errorText(err) });
    });
  const gate = createConfigGate(
    loaded.data,
    async ({ worktreesDir }) => {
      await readVaults();
      await restoreTabs(state, sessions, (key) => findWorktrees(runner, worktreesDir, key));
      stopLoad = vmLoad.start();
      stopQueue = startQueue.start();
    },
    async ({ worktreesDir }) => {
      await readVaults();
      await restoreTabs({ ...state, tabs: sessions.keptTabs().map((k) => k.tab) }, sessions, (key) =>
        findWorktrees(runner, worktreesDir, key),
      );
    },
  );
  const config = gate.current;
  startEventLog({
    limits: pruneLimits(config()),
    askDeleteToday: (bytes) => askDeleteToday((options) => dialog.showMessageBox(options), bytes),
  });
  if (hooks) {
    await mkdir(reviewsDir, { recursive: true });
  }
  const prepared = connected ? await prepareVm() : null;
  if (prepared !== null) {
    warnings.push(prepared);
  }
  appLogger.info('hook', hooks ? 'desktop hooks on' : 'desktop hooks off', {
    localRunner,
    inVm: vm,
    emptyEvents,
  });
  const creds = readCreds(jiraEnvPath());
  void creds.then(
    (c) => {
      setLogSecrets([c.token, Buffer.from(`${c.email}:${c.token}`).toString('base64')]);
    },
    () => undefined,
  );
  const store = createStateStore(state, saveState, readOnly);
  rememberChannel(build.channel, state.channel, process.argv, (channel) => store.patch({ channel })).catch(
    (err: unknown) => {
      appLogger.warn('app', 'failed', { operation: 'rememberChannel', error: errorText(err) });
    },
  );
  const requireConfig = (): MapleConfig => {
    const current = config();
    if (!current) {
      throw new Error('starting session: config is not loaded');
    }
    return current;
  };
  const sessions = new SessionManager({
    config: requireConfig,
    save: (tabs, closedSessions) => store.patch({ tabs, closedSessions }),
    closedSessions: state.closedSessions,
    uuid: randomUUID,
    tmuxConf,
    endTmux: (name) => endTmux(runner, name),
    reconnect,
    runner,
    home,
    hooks,
    saveVaultDir,
  });
  const warnEmpty = (err: unknown): SessionListFile => {
    warnings.push(errorText(err));
    return EMPTY_LIST;
  };
  const vibe = new ListedSessions({
    kind: 'vibe',
    file: 'vibe.json',
    label: 'vibe',
    name: (text) => `Vibe: ${text}`,
    ready: vibeReady({ runner, config: requireConfig, home }),
    keepMs: KEEP_CLOSED_MS,
    sessions,
    dir: configDir(),
    initial: await loadVibeList().catch(warnEmpty),
    uuid: randomUUID,
    now: Date.now,
  });
  const general = new ListedSessions({
    kind: 'general',
    file: 'sessions.json',
    label: 'general',
    name: (text) => `Session: ${text}`,
    ready: () => Promise.resolve(null),
    keepMs: KEEP_CLOSED_MS,
    sessions,
    dir: configDir(),
    initial: await loadSessionList('sessions.json').catch(warnEmpty),
    uuid: randomUUID,
    now: Date.now,
  });
  const terminals = new Terminals({ runner });
  const jira = creds.then((c) => new JiraClient(c));
  jira.catch(() => undefined);
  const getCard = tapDoneSnapshots(
    async (key) => (await jira).getCard(key),
    (key) => sessions.sessionOf(key),
  );
  const prPoller = new PrPoller({
    tabs: () => sessions.list(),
    project: projectByKey,
    branch: (worktree) => currentBranch(runner, worktree),
    remote: (worktree) => originRepo(runner, worktree),
    run: defaultRunner,
  });
  const status = new StatusEngine({
    sessions,
    getCard: prEvents.tapCard(getCard, () => sessions.list()),
    prFor: prEvents.tapPr(
      (tabId, worktree) => prPoller.fresh(tabId, worktree),
      () => sessions.list(),
    ),
    waitLimitMs: () => (config()?.backgroundWaitMinutes ?? DEFAULT_WAIT_MINUTES) * 60_000,
    savedDots: state.dots,
  });
  status.on('status', () => {
    store.patch({ dots: status.dots() }).catch((err: unknown) => {
      appLogger.warn('app', 'failed', { operation: 'saveDots', error: errorText(err) });
    });
  });
  const worktreesDir = (): string => {
    const current = config();
    if (!current) {
      throw new Error('creating worktree: config is not loaded');
    }
    return current.worktreesDir;
  };
  const instructions = hostInstructions(defaultRunner, worktreesDir, homedir(), (plan) =>
    createCardWorktree(runner, plan, 'origin/vibe'),
  );
  let latestMoves: VibeMoves | null = null;
  const vibeDesktop = build.channel === 'vibe' && desktop;
  const stopVibe = vibeDesktop
    ? watchVibe(
        {
          run: defaultRunner,
          mapleSha: build.sha,
          dotclaudeCommit: async () => (await instructions.readCommits()).instructions,
        },
        (m) => {
          latestMoves = m;
          emit(mainWindow, 'app', 'onVibeMoves', m);
        },
      )
    : () => undefined;
  let stopMergeWatch: () => void = () => undefined;
  let latestReleaseBehind: VibeMoves | null = null;
  const stopRelease =
    build.channel === 'release'
      ? watchVibe(
          {
            run: defaultRunner,
            mapleSha: build.sha,
            dotclaudeCommit: desktop && !vm ? async () => (await instructions.readCommits()).main : null,
            head: 'main',
          },
          (behind) => {
            latestReleaseBehind = behind;
            emit(mainWindow, 'app', 'onReleaseBehind', behind);
          },
        )
      : () => undefined;
  const behindTimer =
    build.channel === 'vibe'
      ? setInterval(() => {
          void vibeBehindMain(defaultRunner).then(({ behind, errors }) => {
            if (errors.length > 0) {
              appLogger.warn('app', 'failed', { operation: 'vibeBehindMain', error: errors.join('; ') });
              return;
            }
            behindMain = behind;
            emit(mainWindow, 'app', 'onVibeBehind', behind);
          });
        }, VIBE_POLL_MS)
      : null;
  const startQueue = new StartQueue({
    sessions,
    status,
    limits: () => ({
      startAtOnce: config()?.startAtOnce ?? DEFAULT_START_AT_ONCE,
      maxWorking: config()?.maxWorking ?? DEFAULT_MAX_WORKING,
      maxLoadPerCore: config()?.maxLoadPerCore ?? DEFAULT_MAX_LOAD_PER_CORE,
      minFreeMegabytes: config()?.minFreeMegabytes ?? DEFAULT_MIN_FREE_MEGABYTES,
      startGapSeconds: config()?.startGapSeconds ?? DEFAULT_START_GAP_SECONDS,
    }),
    load: () => vmLoad.current(),
    queued: state.queue,
    prepare: prepareCardWorktree({
      getCard: async (key) => (await jira).getCard(key),
      runner,
      home,
      worktreesDir,
      logger: appLogger,
    }),
    otherAssignee: otherAssignee({
      getCard: async (key) => (await jira).getCard(key),
      me: async () => (await jira).myself(),
      logger: appLogger,
    }),
    save: (queue) => store.patch({ queue }),
  });
  const recorder = new EventRecorder({
    sessions,
    status,
    transcriptOffset: (id) => transcriptOffset(runner, id, projectsDir(home)),
    headSha: (worktree) => headSha(runner, worktree),
  });
  const limitResume = new LimitResume({
    sessions,
    retryMs: () => (config()?.limitRetryMinutes ?? DEFAULT_LIMIT_RETRY_MINUTES) * 60_000,
    giveUpMs: () => (config()?.limitGiveUpHours ?? DEFAULT_LIMIT_GIVE_UP_HOURS) * 60 * 60_000,
  });
  const stopHooks = followHookEvents(
    runner,
    eventsFile,
    (tabId) => sessions.get(tabId) !== null,
    (tabId) => status.lookingUp(tabId),
    (e) => {
      status.hook(e);
      sessions.hook(e);
      limitResume.hook(e);
      recorder.hook(e);
      prEvents.hook(e);
    },
  );
  const autoSync = new AutoSync({
    sessions,
    status,
    getCard,
    pr: (tabId, worktree) => prPoller.latest(tabId, worktree),
  });
  const stopAutoSync = autoSync.start();
  const worktreeCleanup = new WorktreeCleanup({
    sessions,
    status,
    pr: (tabId, worktree) => prPoller.latest(tabId, worktree),
    runner,
  });
  const stopWorktreeCleanup = worktreeCleanup.start();
  const stopPrPoller = prPoller.start();
  status.on('status', (s, prev) => {
    prPoller.dotChanged(s.dot, prev);
  });
  app.on('will-quit', (event) => {
    event.preventDefault();
    stopQueue();
    stopLoad();
    stopKeepAlive();
    stopXena();
    stopVibe();
    stopRelease();
    stopMergeWatch();
    if (behindTimer !== null) {
      clearInterval(behindTimer);
    }
    stopAutoSync();
    stopWorktreeCleanup();
    stopPrPoller();
    sessions.killAll();
    terminals.closeAll();
    stopHooks();
    limitResume.stop();
    void recorder
      .drain()
      .then(() => ssh?.stop())
      .catch((err: unknown) => {
        appLogger.warn('remote', 'failed', { operation: 'stop', error: errorText(err) });
      })
      .then(() => {
        app.exit(0);
      });
  });
  await gate.start();
  if (build.channel === 'release' && desktop && config() !== null) {
    await restoreMainInstructions(instructions).catch((err: unknown) => {
      appLogger.warn('app', 'failed', { operation: 'restoreMainInstructions', error: errorText(err) });
      warnings.push(errorText(err));
    });
  }
  await reopenVibe(process.argv, store.current().lastProject, (key) => vibe.open(key)).catch((err: unknown) => {
    appLogger.warn('app', 'failed', { operation: 'reopenVibe', error: errorText(err) });
    warnings.push(errorText(err));
  });
  const lastProject = store.current().lastProject;
  if (lastProject !== null) {
    await general.open(lastProject);
  }
  if (warning !== null) {
    appLogger.warn('restore', 'loading state', { warning });
  }

  let activeTabId: string | null = null;
  const enabled = async () => store.current().notifications ?? (await notificationsDefault());
  const notifyDeps: NotifyDeps = {
    tab: (tabId) => sessions.get(tabId),
    focused: () => mainWindow?.isFocused() ?? false,
    activeTabId: () => activeTabId,
    enabled,
    project: projectByKey,
    notify: (tab, projectName) => {
      notifyTab(() => mainWindow, tab, projectName);
    },
  };
  status.on('status', (s, prev) => void notifyIfNeeded(notifyDeps, s, prev));

  recordActions(
    uiActionRecorder({
      tab: (id) => sessions.get(id) ?? sessions.keptTabs().find((k) => k.tab.id === id)?.tab ?? null,
      actions: () => config()?.actions ?? [],
      closeNeedsConfirm: (tabId, force) => closeNeedsConfirm(status.statuses(), tabId, force),
      append: (refs, data) => eventLog().append('ui.action', refs, data),
    }),
  );
  const zoom = createZoom(
    () => mainWindow?.webContents ?? null,
    () => store.current().zoom,
    (level) => store.patch({ zoom: level }),
    () => {
      const win = notes.current();
      return win === null ? [] : [win.webContents];
    },
  );
  const vmVibe =
    ssh === null
      ? null
      : (): Promise<void> =>
          switchToVmVibe({
            run: defaultRunner,
            target: vmInstructions(ssh, new LocalRunner()),
            build: () =>
              buildVibe(
                vibeWorktree(worktreesDir(), home),
                async (cmd, args, timeout) => {
                  const result = await ssh.exec([cmd, ...args], { timeout });
                  return { code: result.code, stderr: result.stderr };
                },
                vibePaths(worktreesDir(), home).cwd,
              ),
            start: () => startVmVibe(ssh, vibeTarget(worktreesDir(), home), home),
            openDisplay: () => openVmDisplay(join(homedir(), '.local/state/maple/vm-display.log')),
          });
  const restartVibe = vibeDesktop
    ? async () => {
        appLogger.info('app', 'restarting into vibe', { sha: build.sha });
        try {
          await restartIntoVibe({
            run: defaultRunner,
            target: instructions,
            worktreesDir: worktreesDir(),
            home: homedir(),
            build: () => buildVibe(vibeWorktree(worktreesDir(), homedir()), runCommand),
            relaunch: (target) => {
              relaunchInto(target, (t) => {
                app.relaunch(t);
              });
            },
          });
        } catch (err) {
          appLogger.warn('app', 'failed', { operation: 'restartIntoVibe', error: errorText(err) });
          throw err;
        }
      }
    : null;
  const mergeMain =
    restartVibe === null
      ? null
      : async (restart: () => Promise<void>, unmerged: () => void): Promise<void> => {
          const projectKey = store.current().lastProject;
          if (projectKey === null) {
            throw new Error('merging main into vibe: no project is open');
          }
          appLogger.info('app', 'merging main into vibe', { projectKey });
          const main = await vibeTip(defaultRunner, MAPLE_REPO, 'main').then(
            (sha) => `${MERGE_MAIN} ${sha.slice(0, 7)}`,
            (err: unknown) => {
              appLogger.warn('app', 'failed', { operation: 'readMainTip', error: errorText(err) });
              return MERGE_MAIN;
            },
          );
          const tab = await vibe.start(projectKey, main, MERGE_MAIN_ASK);
          stopMergeWatch();
          stopMergeWatch = restartWhenMerged({
            status,
            tabId: tab.id,
            merged: async () => {
              const { behind, errors } = await vibeBehindMain(defaultRunner);
              if (errors.length > 0) {
                throw new Error(errors.join('; '));
              }
              return behind.maple === 0 && behind.dotclaude === 0;
            },
            close: async () => {
              await sessions.close(tab.id);
              terminals.closeTab(tab.id);
              await vibe.closed(tab.id);
            },
            restart,
            unmerged,
          });
        };
  const dictation = new Dictation({
    transcribers: () => config()?.transcribers ?? [],
    choice: () => store.current().dictation,
    saveChoice: (choice) => store.patch({ dictation: choice }),
    sessions,
    recordPrompt: (tabId, text) => {
      recordAction('dictation:prompt', [tabId, text]);
    },
    transcribe: (transcriber, audioPath) => whisperCli(transcriber, audioPath, defaultRunner),
    log: appLogger,
  });
  const notes = noteWindow({
    preload: join(import.meta.dirname, '../preload/index.cjs'),
    packaged: app.isPackaged,
    rendererUrl: app.isPackaged ? undefined : process.env.ELECTRON_RENDERER_URL,
    indexFile: join(import.meta.dirname, '../renderer/index.html'),
    zoomLevel: () => zoom.level(),
    workAreas: () => screen.getAllDisplays().map((display) => display.workArea),
    quitting: () => quitting,
    save: (bounds) => {
      store.patch({ noteWindow: bounds === null ? null : { bounds } }).catch((err: unknown) => {
        appLogger.warn('app', 'failed', { operation: 'saveNoteWindow', error: errorText(err) });
      });
    },
    addNote: (win, path) => {
      emit(win, 'vault', 'onPopIn', path);
    },
    zoom: (change) => {
      void zoom.set(change);
    },
  });
  const vaultsChanged = () => {
    emit(mainWindow, 'vault', 'onChanged');
    emit(notes.current(), 'vault', 'onChanged');
  };
  const watchVault = vaultWatcher(vaultsChanged, appLogger);
  const watchAllVaults = () => {
    currentVaults().then(
      ({ vaults }) => {
        watchVault(vaults.filter((v) => v.exists).map((v) => v.path));
      },
      (err: unknown) => {
        appLogger.warn('vault', 'failed', { operation: 'watchVault', error: errorText(err) });
      },
    );
  };
  const openNoteWindow = (path: string) => {
    notes.open(path);
    watchAllVaults();
  };
  const savedNotes = store.current().noteWindow;
  if (savedNotes !== null) {
    notes.restore(savedNotes.bounds);
    watchAllVaults();
  }
  registerIpc({
    dictation,
    window: () => mainWindow,
    worktreeFor: (tabId) => sessions.get(tabId)?.worktreePath ?? null,
    project: projectByKey,
    sessions,
    terminals,
    status,
    startQueue,
    startReview: startReview({
      sessions,
      project: projectByKey,
      worktreesDir,
      findPr: (repos, cardKey) => findCardPr(defaultRunner, repos, cardKey),
      prepare: (plan) => prepareReviewWorktree(runner, plan),
      logger: appLogger,
    }),
    prs: prPoller,
    jira,
    jiraCreds: creds,
    watchVault,
    openNoteWindow,
    vaultsChanged: () => {
      vaultsChanged();
      watchAllVaults();
    },
    reviewsDir,
    setActiveTab: (tabId) => {
      if (activeTabId !== null && activeTabId !== tabId) {
        status.left(activeTabId);
      }
      activeTabId = tabId;
      autoSync.activate(tabId);
    },
    notificationsChoice: () => store.current().notifications,
    setNotifications: (on) => store.patch({ notifications: on }),
    warnings: () => warnings,
    xenaStatus: xenaNow,
    configLoaded: async (next) => {
      await gate.loaded(next);
      prPoller.refresh();
    },
    setLastProject: (key) => store.patch({ lastProject: key }),
    lastProject: () => Promise.resolve(store.current().lastProject),
    setSeen: (seen) => store.patch({ seen }),
    seen: () => Promise.resolve(store.current().seen),
    setZoom: zoom.set,
    runner,
    home,
    lists: { vibe, general },
    channel: () =>
      channelInfo({
        build,
        version: app.getVersion(),
        home: homedir(),
        worktreesDir: config()?.worktreesDir ?? null,
        desktop,
        vm: ssh !== null,
        exists: (path) => Promise.resolve(existsSync(path)),
      }),
    switchChannel: async (to) => {
      appLogger.info('app', 'switching channel', { from: build.channel, to });
      try {
        await switchChannel(to, {
          current: build.channel,
          home: homedir(),
          worktreesDir: config()?.worktreesDir ?? null,
          desktop,
          vmVibe,
          exists: (path) => Promise.resolve(existsSync(path)),
          build: (dir) => buildVibe(dir, runCommand),
          save: (channel) => store.patch({ channel }),
          relaunch: (target) => {
            relaunchInto(target, (t) => {
              app.relaunch(t);
            });
          },
        });
      } catch (err) {
        appLogger.warn('app', 'failed', { operation: 'switchChannel', error: errorText(err) });
        throw err;
      }
    },
    vibeMoves: () => latestMoves,
    restartIntoVibe: restartVibe,
    vibeBehind: () => behindMain,
    mergeMain,
    releaseBehind: () => latestReleaseBehind,
    updateRelease:
      build.channel === 'release'
        ? async () => {
            const behind = latestReleaseBehind;
            if (behind === null) {
              throw new Error('updating Maple: main has not been checked yet');
            }
            appLogger.info('app', 'updating release', { sha: build.sha, behind });
            try {
              await updateRelease({
                run: runCommand,
                read: defaultRunner,
                home: homedir(),
                worktreesDir: worktreesDir(),
                behind,
                relaunch: (target) => {
                  relaunchInto(target, (t) => {
                    app.relaunch(t);
                  });
                },
              });
            } catch (err) {
              appLogger.warn('app', 'failed', { operation: 'updateRelease', error: errorText(err) });
              throw err;
            }
          }
        : null,
  });
  app.on('before-quit', (event) => {
    quitting = !event.defaultPrevented;
  });
  return zoom;
}

if (claimInstance(app)) {
  app.on('second-instance', () => {
    if (mainWindow?.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow?.focus();
  });
  void app
    .whenReady()
    .then(async () => {
      const booted = await boot();
      const target = startupTarget(
        booted.build.channel,
        booted.saved.state.channel,
        process.argv,
        booted.loaded.data?.worktreesDir ?? null,
        homedir(),
        existsSync,
      );
      if (target) {
        appLogger.info('app', 'opening the saved vibe channel', { execPath: target.execPath });
        relaunchInto(target, (t) => {
          app.relaunch(t);
        });
        app.exit(0);
        return;
      }
      const zoom = await start(booted);
      await createWindow(zoom);
      app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
          void createWindow(zoom);
        }
      });
    })
    .catch((err: unknown) => {
      showStartupFailure(err, {
        showErrorBox: (title, content) => {
          dialog.showErrorBox(title, content);
        },
        quit: () => {
          app.quit();
        },
      });
    });
} else {
  app.quit();
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
