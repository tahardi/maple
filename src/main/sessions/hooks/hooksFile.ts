import { mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { errorText } from '@shared/errors/errorText';
import type { HookEvent } from '@shared/types/tabs/hookEvent';
import { worktreeClaudePaths } from './worktreeClaudePaths';

const EVENT_FILTER =
  '{tabId:$tabId,event:$event,notificationType:((.notification_type|strings)//null),' +
  'backgroundTasks:[(.background_tasks//[])[].type|strings],crons:((.session_crons//[])|length),' +
  'sessionId:((.session_id|strings)//null),source:((.source|strings)//null),error:((.error|strings)//null),' +
  'errorDetails:(if (.error|type)=="string" then ' +
  '(((.error_details|strings)//(.last_assistant_message|strings)|.[0:500])//null) else null end)}';

export function hookCommand(event: HookEvent['event']): string {
  const target = '"${MAPLE_HOOKS_FILE:-/dev/null}"';
  return `/usr/bin/jq -c --arg tabId "$MAPLE_TAB_ID" --arg event ${event} '${EVENT_FILTER}' >> ${target}`;
}

export function writeHooksFile(
  file: string,
  writeDirs: readonly string[],
  eventsFile: string,
  worktreesDir: string,
): void {
  const wts = resolve(worktreesDir);
  const hook = (event: HookEvent['event']) => [{ type: 'command', command: hookCommand(event) }];
  const content = {
    env: { MAPLE_HOOKS_FILE: eventsFile },
    hooks: {
      Stop: [{ hooks: hook('Stop') }],
      UserPromptSubmit: [{ hooks: hook('UserPromptSubmit') }],
      SessionStart: [{ hooks: hook('SessionStart') }],
      Notification: [{ matcher: 'permission_prompt', hooks: hook('Notification') }],
      StopFailure: [{ hooks: hook('StopFailure') }],
    },
    permissions: {
      deny: [
        `Edit(/${wts}/.claude/**)`,
        `Edit(/${wts}/.mcp.json)`,
        `Edit(/${wts}/*/.claude/**)`,
        `Edit(/${wts}/*/.mcp.json)`,
      ],
    },
    sandbox: {
      enabled: true,
      failIfUnavailable: true,
      allowUnsandboxedCommands: false,
      filesystem: { allowWrite: [...writeDirs], denyWrite: worktreeClaudePaths(wts) },
    },
  };
  try {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(`${file}.tmp`, JSON.stringify(content, null, 2));
    renameSync(`${file}.tmp`, file);
  } catch (err) {
    throw new Error(`writing session settings: ${errorText(err)}`);
  }
}
