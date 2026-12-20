import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { HookEvent } from '@shared/types/tabs/hookEvent';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { followHookEvents } from '../../src/main/sessions/hooks/hookEvents';
import { writeHooksFile } from '../../src/main/sessions/hooks/hooksFile';
import { createLogger } from '../../src/main/app/log/log';
import { LocalRunner } from '../../src/main/remote/localRunner';

function runClaude(args: string[], env: Record<string, string>): Promise<{ code: number | null; stdout: string }> {
  return new Promise((done, fail) => {
    const child = spawn('claude', args, { env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'inherit'] });
    let stdout = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      stdout += chunk;
    });
    child.on('error', fail);
    child.on('close', (code) => {
      done({ code, stdout });
    });
  });
}

describe('claude hooks', () => {
  let dir = '';
  let eventsFile = '';
  let flags: string[] = [];
  let stop: () => void = () => undefined;
  let events: HookEvent[] = [];

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'maple-live-'));
    eventsFile = join(dir, 'hooks.jsonl');
    events = [];
    await writeFile(eventsFile, '');
    stop = followHookEvents(
      new LocalRunner(),
      eventsFile,
      () => true,
      () => false,
      (e) => events.push(e),
      createLogger(() => undefined),
    );
    const hooks = join(dir, 'hooksFile.json');
    writeHooksFile(hooks, [join(dir, 'reviews')], join(dir, 'hooks.jsonl'), join(dir, 'wts'));
    flags = ['--dangerously-skip-permissions', '--settings', hooks];
  });

  afterEach(async () => {
    stop();
    await rm(dir, { recursive: true, force: true });
  });

  test('reports Stop and UserPromptSubmit, then resumes', async () => {
    // given
    const sessionId = randomUUID();
    // when
    const first = await runClaude(['-p', 'Reply with the single word ok.', ...flags, '--session-id', sessionId], {
      MAPLE_TAB_ID: 'live-1',
      MAPLE_HOOKS_FILE: eventsFile,
    });
    // then
    expect(first.code).toBe(0);
    expect(first.stdout.toLowerCase()).toContain('ok');
    await vi.waitFor(() => {
      expect(events).toContainEqual({
        tabId: 'live-1',
        event: 'UserPromptSubmit',
        notificationType: null,
        backgroundTasks: [],
        crons: 0,
        sessionId: expect.any(String) as unknown,
        source: null,
        error: null,
        errorDetails: null,
      });
      expect(events).toContainEqual({
        tabId: 'live-1',
        event: 'Stop',
        notificationType: null,
        backgroundTasks: [],
        crons: 0,
        sessionId: expect.any(String) as unknown,
        source: null,
        error: null,
        errorDetails: null,
      });
    });
    // when
    const second = await runClaude(['-p', 'Reply with the single word again.', ...flags, '--resume', sessionId], {
      MAPLE_TAB_ID: 'live-2',
      MAPLE_HOOKS_FILE: eventsFile,
    });
    // then
    expect(second.code).toBe(0);
    await vi.waitFor(() => {
      expect(events).toContainEqual({
        tabId: 'live-2',
        event: 'UserPromptSubmit',
        notificationType: null,
        backgroundTasks: [],
        crons: 0,
        sessionId: expect.any(String) as unknown,
        source: null,
        error: null,
        errorDetails: null,
      });
      expect(events).toContainEqual({
        tabId: 'live-2',
        event: 'Stop',
        notificationType: null,
        backgroundTasks: [],
        crons: 0,
        sessionId: expect.any(String) as unknown,
        source: null,
        error: null,
        errorDetails: null,
      });
    });
  });

  test('exits non-zero within five seconds when resuming an unknown session', async () => {
    // given
    const sessionId = randomUUID();
    const started = Date.now();
    // when
    const result = await runClaude(['-p', 'Reply with the single word ok.', ...flags, '--resume', sessionId], {
      MAPLE_TAB_ID: 'live-3',
      MAPLE_HOOKS_FILE: eventsFile,
    });
    // then
    expect(result.code).not.toBe(0);
    expect(Date.now() - started).toBeLessThan(5000);
    expect(events.filter((e) => e.tabId === 'live-3')).toEqual([]);
  });
});
