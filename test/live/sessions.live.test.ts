import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import type { HookEvent } from '@shared/types/tabs/hookEvent';
import type { MapleConfig } from '@shared/types/config/mapleConfig';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { expandHome } from '../../src/main/app/config/config';
import { createLogger } from '../../src/main/app/log/log';
import { LocalRunner } from '../../src/main/remote/localRunner';
import { followHookEvents } from '../../src/main/sessions/hooks/hookEvents';
import { SessionManager } from '../../src/main/sessions/SessionManager';
import { endTmux, writeTmuxConf } from '../../src/main/sessions/tmux';

const silent = createLogger(() => undefined);

function settled(sessions: SessionManager, tabId: string, quietMs = 2000): Promise<void> {
  return new Promise((done) => {
    let timer = setTimeout(done, quietMs);
    const onData = (id: string) => {
      if (id === tabId) {
        clearTimeout(timer);
        timer = setTimeout(() => {
          sessions.off('data', onData);
          done();
        }, quietMs);
      }
    };
    sessions.on('data', onData);
  });
}

function hookEvent(tabId: string, event: string): unknown {
  return {
    tabId,
    event,
    notificationType: null,
    backgroundTasks: [],
    crons: 0,
    sessionId: expect.any(String) as unknown,
    source: null,
  };
}

describe('SessionManager with a real claude', () => {
  let dir = '';
  let events: HookEvent[] = [];
  let stop: () => void = () => undefined;
  let sessions: SessionManager | null = null;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'maple-live-'));
    events = [];
    await writeFile(join(dir, 'hooks.jsonl'), '');
    stop = followHookEvents(
      new LocalRunner(),
      join(dir, 'hooks.jsonl'),
      () => true,
      () => false,
      (e) => events.push(e),
      silent,
    );
  });

  afterEach(async () => {
    for (const tab of sessions?.list() ?? []) {
      await sessions?.close(tab.id);
    }
    stop();
    await rm(dir, { recursive: true, force: true });
  });

  test('reports hooks from an interactive planner session through the runner, then resumes it', async () => {
    // given
    const config: MapleConfig = {
      worktreesDir: dir,
      notifications: false,
      backgroundWaitMinutes: 15,
      limitRetryMinutes: 15,
      limitGiveUpHours: 3,
      eventKeepDays: 365,
      eventMaxMegabytes: 200,
      stateBackups: 3,
      startAtOnce: 4,
      startGapSeconds: 90,
      maxWorking: 8,
      maxLoadPerCore: 0.8,
      minFreeMegabytes: 2048,
      actions: [],
      remote: null,
      transcribers: [],
      projects: [
        {
          name: 'Maple',
          jiraKey: 'MPL',
          jiraBoardId: 9,
          plannerDir: expandHome('~/Documents/code/maple'),
          repo: 'tahardi/maple',
          otherRepos: [],
        },
      ],
    };
    const runner = new LocalRunner();
    const manager = new SessionManager({
      config: () => config,
      save: () => Promise.resolve(),
      closedSessions: {},
      uuid: randomUUID,
      tmuxConf: await writeTmuxConf(runner, homedir()),
      endTmux: (name) => endTmux(runner, name),
      reconnect: () => Promise.resolve(true),
      runner,
      home: homedir(),
      hooks: {
        file: join(dir, 'hooksFile.json'),
        events: join(dir, 'hooks.jsonl'),
        reviewsDir: join(dir, 'reviews'),
      },
      saveVaultDir: () => {
        throw new Error('reading vaults: not used in live tests');
      },
      logger: silent,
    });
    sessions = manager;
    const resumed: boolean[] = [];
    manager.on('spawn', (_tabId, _prompted, wasResumed) => resumed.push(wasResumed));
    // when
    const tab = manager.openPlanner('MPL', null);
    await settled(manager, tab.id);
    manager.sendPrompt(tab.id, 'Reply with the single word ok.');
    // then
    await vi.waitFor(
      () => {
        expect(events).toContainEqual(hookEvent(tab.id, 'UserPromptSubmit'));
        expect(events).toContainEqual(hookEvent(tab.id, 'Stop'));
      },
      { timeout: 90_000, interval: 500 },
    );
    expect(manager.isAlive(tab.id)).toBe(true);
    // when
    await manager.close(tab.id);
    events = [];
    const again = manager.openPlanner('MPL', tab.sessionId);
    await settled(manager, again.id);
    manager.sendPrompt(again.id, 'Reply with the single word again.');
    // then
    expect(again.sessionId).toBe(tab.sessionId);
    expect(resumed).toEqual([false, true]);
    await vi.waitFor(
      () => {
        expect(events).toContainEqual(hookEvent(again.id, 'Stop'));
      },
      { timeout: 90_000, interval: 500 },
    );
    expect(manager.isAlive(again.id)).toBe(true);
  });
});
