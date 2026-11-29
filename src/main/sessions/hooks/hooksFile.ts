import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { HookEvent } from '@shared/types/tabs/hookEvent';

const EVENT_FILTER =
  '{tabId:$tabId,event:$event,notificationType:((.notification_type|strings)//null),' +
  'backgroundTasks:[(.background_tasks//[])[].type|strings],crons:((.session_crons//[])|length),' +
  'sessionId:((.session_id|strings)//null),source:((.source|strings)//null)}';

export function hookCommand(event: HookEvent['event']): string {
  const target = '"${MAPLE_HOOKS_FILE:-/dev/null}"';
  return `/usr/bin/jq -c --arg tabId "$MAPLE_TAB_ID" --arg event ${event} '${EVENT_FILTER}' >> ${target}`;
}

export async function writeHooksFile(dir: string, findingsDir: string, eventsFile: string): Promise<string> {
  const hook = (event: HookEvent['event']) => [{ type: 'command', command: hookCommand(event) }];
  const content = {
    env: { MAPLE_HOOKS_FILE: eventsFile },
    hooks: {
      Stop: [{ hooks: hook('Stop') }],
      UserPromptSubmit: [{ hooks: hook('UserPromptSubmit') }],
      SessionStart: [{ hooks: hook('SessionStart') }],
      Notification: [{ matcher: 'permission_prompt', hooks: hook('Notification') }],
    },
    sandbox: {
      enabled: true,
      failIfUnavailable: true,
      allowUnsandboxedCommands: false,
      filesystem: { allowWrite: [findingsDir] },
    },
  };
  const path = join(dir, 'hooksFile.json');
  await mkdir(dir, { recursive: true });
  await writeFile(path, JSON.stringify(content, null, 2));
  return path;
}
