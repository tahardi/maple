import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { HookEvent } from '@shared/types/tabs/hookEvent';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { eventSchema } from './hookEvents';
import { hookCommand, writeHooksFile } from './hooksFile';
import { worktreeClaudePaths } from './worktreeClaudePaths';

type Hooks = { hooks: Record<string, { matcher?: string; hooks: { type: string; command: string }[] }[]> };

const EVENTS: HookEvent['event'][] = ['UserPromptSubmit', 'Stop', 'SessionStart', 'Notification', 'StopFailure'];

function jqCommand(event: string): string {
  return (
    `/usr/bin/jq -c --arg tabId "$MAPLE_TAB_ID" --arg event ${event} ` +
    `'{tabId:$tabId,event:$event,notificationType:((.notification_type|strings)//null),` +
    `backgroundTasks:[(.background_tasks//[])[].type|strings],crons:((.session_crons//[])|length),` +
    `sessionId:((.session_id|strings)//null),source:((.source|strings)//null),error:((.error|strings)//null),` +
    `errorDetails:(if (.error|type)=="string" then ` +
    `(((.error_details|strings)//(.last_assistant_message|strings)|.[0:500])//null) else null end)}' ` +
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

  test('writes nothing and succeeds when no events file is set', () => {
    // given
    const env = { ...process.env, MAPLE_TAB_ID: 'tab-1', MAPLE_HOOKS_FILE: undefined };

    // when
    execFileSync('sh', ['-c', hookCommand('Stop')], { env, cwd: dir, input: '{}' });

    // then
    expect(readdirSync(dir)).toEqual([]);
  });

  test.each([
    { name: 'an empty payload', payload: {} },
    {
      name: 'mistyped simple values',
      payload: { session_id: 1, background_tasks: [{ type: 2 }], session_crons: [], notification_type: [], source: {} },
    },
  ])('defaults $name', async ({ payload }) => {
    // given
    const path = join(dir, 'hooks.jsonl');
    const env = { ...process.env, MAPLE_TAB_ID: 'tab-1', MAPLE_HOOKS_FILE: path };

    // when
    execFileSync('sh', ['-c', hookCommand('Stop')], { env, input: JSON.stringify(payload) });

    // then
    const line = JSON.parse(await readFile(path, 'utf8')) as unknown;
    expect(eventSchema.parse(line)).toEqual({
      tabId: 'tab-1',
      event: 'Stop',
      notificationType: null,
      backgroundTasks: [],
      crons: 0,
      sessionId: null,
      source: null,
      error: null,
      errorDetails: null,
    });
  });

  test.each([
    {
      name: 'keeps the failure type and message, cut to 500 characters',
      event: 'StopFailure' as const,
      payload: { error: 'rate_limit', error_details: 'x'.repeat(600), last_assistant_message: 'API Error' },
      want: { error: 'rate_limit', errorDetails: 'x'.repeat(500) },
    },
    {
      name: 'falls back to the last message when the failure has no details',
      event: 'StopFailure' as const,
      payload: { error: 'rate_limit', last_assistant_message: 'limit reached, resets 3pm' },
      want: { error: 'rate_limit', errorDetails: 'limit reached, resets 3pm' },
    },
    {
      name: 'cuts a long message of emoji to 500 characters Maple still accepts',
      event: 'StopFailure' as const,
      payload: { error: 'rate_limit', error_details: '😀'.repeat(600) },
      want: { error: 'rate_limit', errorDetails: '😀'.repeat(500) },
    },
    {
      name: 'cuts a long last message to 500 characters',
      event: 'StopFailure' as const,
      payload: { error: 'rate_limit', error_details: 7, last_assistant_message: 'y'.repeat(600) },
      want: { error: 'rate_limit', errorDetails: 'y'.repeat(500) },
    },
    {
      name: 'leaves the message empty when the failure has none',
      event: 'StopFailure' as const,
      payload: { error: 'rate_limit' },
      want: { error: 'rate_limit', errorDetails: null },
    },
    {
      name: 'leaves out the message when the error type is not text',
      event: 'StopFailure' as const,
      payload: { error: 429, error_details: 'Too Many Requests', last_assistant_message: 'API Error' },
      want: { error: null, errorDetails: null },
    },
    {
      name: 'leaves out the reply of a turn that did not fail',
      event: 'Stop' as const,
      payload: { last_assistant_message: 'All done.' },
      want: { error: null, errorDetails: null },
    },
  ])('$name', async ({ event, payload, want }) => {
    // given
    const path = join(dir, 'hooks.jsonl');
    const env = { ...process.env, MAPLE_TAB_ID: 'tab-1', MAPLE_HOOKS_FILE: path };

    // when
    execFileSync('sh', ['-c', hookCommand(event)], { env, input: JSON.stringify(payload) });

    // then
    const line = JSON.parse(await readFile(path, 'utf8')) as unknown;
    expect(eventSchema.parse(line)).toMatchObject({ event, ...want });
  });

  test('the commands append valid event lines', async () => {
    // given
    const path = join(dir, 'hooks.jsonl');
    const payload = {
      session_id: '0f8c2b1e-4d5a-4b6c-8e7f-9a0b1c2d3e4f',
      background_tasks: [{ type: 'shell' }],
      session_crons: [1],
      source: 'resume',
    };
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
        sessionId: '0f8c2b1e-4d5a-4b6c-8e7f-9a0b1c2d3e4f',
        source: 'resume',
        error: null,
        errorDetails: null,
      })),
    );
  });
});

describe('writeHooksFile', () => {
  let dir = '';
  let wts = '';
  let file = '';

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'hooks-file-'));
    wts = await mkdtemp(join(tmpdir(), 'hooks-file-wts-'));
    await mkdir(join(wts, 'a'));
    file = join(dir, 'hooksFile.json');
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
    await rm(wts, { recursive: true, force: true });
  });

  test('writes the five hooks and the sandbox block', async () => {
    // when
    writeHooksFile(file, ['/f'], '/e/hooks.jsonl', wts);

    // then
    const parsed = JSON.parse(await readFile(file, 'utf8')) as Hooks & { sandbox: unknown };
    expect(Object.keys(parsed.hooks).sort()).toEqual([
      'Notification',
      'SessionStart',
      'Stop',
      'StopFailure',
      'UserPromptSubmit',
    ]);
    expect(parsed.hooks.Notification[0].matcher).toBe('permission_prompt');
    expect(parsed.hooks.SessionStart[0].matcher).toBeUndefined();
    expect(parsed.hooks.StopFailure[0].matcher).toBeUndefined();
    expect(parsed.sandbox).toHaveProperty('enabled', true);
  });

  test('writes the same commands the VM managed settings hold', async () => {
    // when
    writeHooksFile(file, ['/f'], '/e/hooks.jsonl', wts);

    // then
    const parsed = JSON.parse(await readFile(file, 'utf8')) as Hooks;
    for (const event of EVENTS) {
      expect(parsed.hooks[event][0].hooks).toEqual([{ type: 'command', command: hookCommand(event) }]);
    }
  });

  test('pins the events file so a repo setting cannot move it', async () => {
    // when
    writeHooksFile(file, ['/f'], '/home/me/.config/maple/hooks.jsonl', wts);

    // then
    const parsed = JSON.parse(await readFile(file, 'utf8')) as { env: unknown };
    expect(parsed.env).toEqual({ MAPLE_HOOKS_FILE: '/home/me/.config/maple/hooks.jsonl' });
  });

  test('turns the sandbox on with no escape hatch and allows writes to the given dirs', async () => {
    // given
    const writeDirs = ['/home/me/.config/maple/reviews'];

    // when
    writeHooksFile(file, writeDirs, '/e/hooks.jsonl', wts);

    // then
    const parsed = JSON.parse(await readFile(file, 'utf8')) as { sandbox: unknown };
    expect(parsed.sandbox).toEqual({
      enabled: true,
      failIfUnavailable: true,
      allowUnsandboxedCommands: false,
      filesystem: { allowWrite: writeDirs, denyWrite: worktreeClaudePaths(wts) },
    });
  });

  test('denies Claude file tools in every worktree Claude folder and server file', async () => {
    // when
    writeHooksFile(file, ['/f'], '/e/hooks.jsonl', wts);

    // then
    const parsed = JSON.parse(await readFile(file, 'utf8')) as { permissions: unknown };
    expect(parsed.permissions).toEqual({
      deny: [
        `Edit(/${wts}/.claude/**)`,
        `Edit(/${wts}/.mcp.json)`,
        `Edit(/${wts}/*/.claude/**)`,
        `Edit(/${wts}/*/.mcp.json)`,
      ],
    });
  });

  test('cleans a trailing slash off the worktrees dir in the file tool rules', async () => {
    // when
    writeHooksFile(file, ['/f'], '/e/hooks.jsonl', `${wts}/`);

    // then
    const parsed = JSON.parse(await readFile(file, 'utf8')) as { permissions: { deny: string[] } };
    expect(parsed.permissions.deny).toEqual([
      `Edit(/${wts}/.claude/**)`,
      `Edit(/${wts}/.mcp.json)`,
      `Edit(/${wts}/*/.claude/**)`,
      `Edit(/${wts}/*/.mcp.json)`,
    ]);
  });

  test('replaces the file without leaving a temp file behind', () => {
    // given
    writeHooksFile(file, ['/f'], '/e/hooks.jsonl', wts);

    // when
    writeHooksFile(file, ['/f'], '/e/hooks.jsonl', wts);

    // then
    expect(readdirSync(dir)).toEqual(['hooksFile.json']);
  });

  test('creates the config dir when it is missing', async () => {
    // given
    const missing = join(dir, 'nested', 'maple', 'hooksFile.json');

    // when
    writeHooksFile(missing, ['/f'], '/e/hooks.jsonl', wts);

    // then
    expect(JSON.parse(await readFile(missing, 'utf8'))).toHaveProperty('hooks.Stop');
  });
});
