import { execFileSync, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { _electron, test, type ElectronApplication } from '@playwright/test';
import { startJiraServer } from './jiraServer';
import { startSshVm } from './sshVm';

const fixtures = import.meta.dirname;

export type XenaReply = { code: number; stdout: string } | { hang: true };

export const greenXena = {
  version: 1,
  cut: false,
  health: [{ name: 'vm', ok: true, detail: '' }],
  alerts: [],
  guard: { last_run: '2026-12-29T00:00:00Z', passed: true },
  audit: { last_run: '2026-12-29T00:00:00Z', drift: 0 },
};

export async function sandbox({ jiraDown = false, vm = false }: { jiraDown?: boolean; vm?: boolean } = {}) {
  const jira = await startJiraServer(jiraDown);
  const root = mkdtempSync(join(tmpdir(), 'maple-e2e-'));
  const configDir = join(root, 'config');
  const plannerDir = join(root, 'planner');
  const worktreesDir = join(root, 'worktrees');
  for (const dir of [configDir, plannerDir, worktreesDir]) {
    mkdirSync(dir);
  }
  const bin = join(fixtures, 'bin');
  const farPath = [bin, dirname(process.execPath), '/usr/local/bin', '/usr/bin', '/bin'].join(delimiter);
  const keepSshdLog = () => {
    const sshdLog = join(root, 'vm', 'sshd.log');
    if (existsSync(sshdLog)) {
      copyFileSync(sshdLog, test.info().outputPath('sshd.log'));
    }
  };
  const sshVm = vm
    ? await startSshVm(root, farPath).catch(async (err: unknown) => {
        keepSshdLog();
        await jira.close();
        rmSync(root, { recursive: true, force: true });
        throw err;
      })
    : null;
  const config = JSON.parse(
    readFileSync(join(fixtures, 'config/config.json'), 'utf8')
      .replace('__PLANNER_DIR__', plannerDir)
      .replace('__WORKTREES_DIR__', sshVm === null ? worktreesDir : '~/worktrees'),
  ) as Record<string, unknown>;
  const remote = sshVm && { ...sshVm.remote, knownHostsPath: '~/.config/xena/known_hosts' };
  writeFileSync(join(configDir, 'config.json'), JSON.stringify(remote === null ? config : { ...config, remote }));
  const jiraEnv = join(root, 'jira.env');
  writeFileSync(jiraEnv, `JIRA_SITE=${jira.url}\n${readFileSync(join(fixtures, 'jira.env'), 'utf8')}`);
  writeFileSync(
    join(root, '.claude.json'),
    JSON.stringify({ projects: { [plannerDir]: { hasTrustDialogAccepted: true } } }),
  );
  const xenaStatus = join(root, 'xena-status.json');
  const xena = (reply: XenaReply): void => {
    writeFileSync(xenaStatus, JSON.stringify(reply));
  };
  xena({ code: 0, stdout: JSON.stringify(greenXena) });
  const parent = Object.fromEntries(
    Object.entries(process.env).filter((entry): entry is [string, string] => entry[1] !== undefined),
  );
  const env = {
    ...parent,
    PATH: [bin, parent.PATH].join(delimiter),
    MAPLE_CONFIG_DIR: configDir,
    MAPLE_JIRA_ENV: jiraEnv,
    HOME: root,
    TMUX_TMPDIR: root,
    FAKE_XENA_STATUS: xenaStatus,
    ...(sshVm === null ? { MAPLE_LOCAL_RUNNER: '1' } : { XDG_RUNTIME_DIR: root }),
  };
  const tmux = (...args: string[]) => execFileSync('tmux', ['-L', 'maple', ...args], { env }).toString();
  const eventsLog = test.info().outputPath('events.log');
  const events = (line: string) => {
    appendFileSync(eventsLog, `${new Date().toISOString()} ${line}\n`);
  };
  const launch = async () => {
    events('launch');
    const app = await _electron.launch({ args: ['--disable-gpu', 'out/main/index.js'], env });
    await app.context().tracing.start({ screenshots: true, snapshots: true });
    app.process().stderr?.on('data', (chunk: Buffer) => {
      events(`stderr ${chunk.toString().trim()}`);
    });
    app.on('window', (page) => {
      events(`window ${page.url()}`);
      page.on('load', () => {
        events('page load');
      });
      page.on('crash', () => {
        events('page crash');
      });
      page.on('close', () => {
        events('page close');
      });
      page.on('console', (msg) => {
        events(`console ${msg.type()} ${msg.text()}`);
      });
      page.on('pageerror', (err) => {
        events(`pageerror ${err.message}`);
      });
    });
    return app;
  };
  const crash = async (app: ElectronApplication) => {
    const exited = new Promise((resolve) => app.process().once('exit', resolve));
    app.process().kill('SIGKILL');
    await exited;
  };
  const cleanup = async (app: ElectronApplication) => {
    for (const [i, page] of app.windows().entries()) {
      await page.screenshot({ path: test.info().outputPath(`window-${String(i)}.png`) }).catch(() => undefined);
    }
    await app
      .context()
      .tracing.stop({ path: test.info().outputPath('app-trace.zip') })
      .catch(() => undefined);
    const closed = app.waitForEvent('close');
    app.process().kill('SIGKILL');
    spawnSync('tmux', ['-L', 'maple', 'kill-server'], { env });
    await closed;
    await sshVm?.close();
    await jira.close();
    const log = join(configDir, 'logs', 'main.log');
    if (existsSync(log)) {
      copyFileSync(log, test.info().outputPath('main.log'));
    }
    keepSshdLog();
    writeFileSync(test.info().outputPath('jira-requests.log'), jira.requests.join('\n'));
    rmSync(root, { recursive: true, force: true });
  };
  return { tmux, launch, crash, cleanup, xena, vm: sshVm };
}
