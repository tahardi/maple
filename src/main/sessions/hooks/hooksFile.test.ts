import { execFileSync } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { HookEvent } from '@shared/types/tabs/hookEvent';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { eventSchema } from './hookEvents';
import { hookCommand, writeHooksFile } from './hooksFile';

type Hooks = { hooks: Record<string, { matcher?: string; hooks: { type: string; command: string }[] }[]> };

const EVENTS: HookEvent['event'][] = ['UserPromptSubmit', 'Stop', 'SessionStart', 'Notification'];

function jqCommand(event: string): string {
  return (
    `jq -c --arg tabId "$MAPLE_TAB_ID" --arg event ${event} ` +
    `'{tabId:$tabId,event:$event,notificationType:((.notification_type|strings)//null),` +
    `backgroundTasks:[(.background_tasks//[])[].type|strings],crons:((.session_crons//[])|length),` +
    `sessionId:((.session_id|strings)//null),source:((.source|strings)//null)}' ` +
    `>> "\${MAPLE_HOOKS_FILE:-/dev/null}"`
  );
}

describe('hookCommand', () => {
  let dir = '';

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'hooks-file-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test.each(EVENTS)('builds the %s command', (event) => {
    // when
    const command = hookCommand(event);

    // then
    expect(command).toBe(jqCommand(event));
  });

  test('the commands append valid event lines', async () => {
    // given
    const path = join(dir, 'hooks.jsonl');
    const payload = { session_id: 's1', background_tasks: [{ type: 'shell' }], session_crons: [1], source: 'resume' };
    const env = { ...process.env, MAPLE_TAB_ID: 'tab-1', MAPLE_HOOKS_FILE: path };

    // when
    for (const event of EVENTS) {
      const stdin = event === 'Notification' ? { ...payload, notification_type: 'permission_prompt' } : payload;
      execFileSync('sh', ['-c', hookCommand(event)], { env, input: JSON.stringify(stdin) });
    }

    // then
    const lines = (await readFile(path, 'utf8')).trimEnd().split('\n');
    expect(lines.map((line) => eventSchema.parse(JSON.parse(line)))).toEqual(
      EVENTS.map((event) => ({
        tabId: 'tab-1',
        event,
        notificationType: event === 'Notification' ? 'permission_prompt' : null,
        backgroundTasks: ['shell'],
        crons: 1,
        sessionId: 's1',
        source: 'resume',
      })),
    );
  });
});

describe('writeHooksFile', () => {
  let dir = '';

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'hooks-file-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  test('writes the four hooks and the sandbox block', async () => {
    // when
    const path = await writeHooksFile(dir, '/f');

    // then
    expect(path).toBe(join(dir, 'hooksFile.json'));
    const parsed = JSON.parse(await readFile(path, 'utf8')) as Hooks & { sandbox: unknown };
    expect(Object.keys(parsed.hooks).sort()).toEqual(['Notification', 'SessionStart', 'Stop', 'UserPromptSubmit']);
    expect(parsed.hooks.Notification[0].matcher).toBe('permission_prompt');
    expect(parsed.hooks.SessionStart[0].matcher).toBeUndefined();
    expect(parsed.sandbox).toHaveProperty('enabled', true);
  });

  test('writes the same commands the VM managed settings hold', async () => {
    // when
    const path = await writeHooksFile(dir, '/f');

    // then
    const parsed = JSON.parse(await readFile(path, 'utf8')) as Hooks;
    for (const event of EVENTS) {
      expect(parsed.hooks[event][0].hooks).toEqual([{ type: 'command', command: hookCommand(event) }]);
    }
  });

  test('turns the sandbox on with no escape hatch and allows writes to the findings dir', async () => {
    // given
    const findingsDir = '/home/me/.config/maple/findings';

    // when
    const path = await writeHooksFile(dir, findingsDir);

    // then
    const parsed = JSON.parse(await readFile(path, 'utf8')) as { sandbox: unknown };
    expect(parsed.sandbox).toEqual({
      enabled: true,
      failIfUnavailable: true,
      allowUnsandboxedCommands: false,
      filesystem: { allowWrite: [findingsDir] },
    });
  });

  test('creates the config dir when it is missing', async () => {
    // given
    const missing = join(dir, 'nested', 'maple');

    // when
    const path = await writeHooksFile(missing, '/f');

    // then
    expect(JSON.parse(await readFile(path, 'utf8'))).toHaveProperty('hooks.Stop');
  });
});
