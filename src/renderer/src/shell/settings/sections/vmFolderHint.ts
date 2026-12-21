import { isRecord } from './records';

const VM_FOLDER_HINT = "This is a folder in the VM, but suggestions and Browse… show this computer's folders";

export function vmFolderHint(config: Record<string, unknown>): string | undefined {
  return isRecord(config.remote) ? VM_FOLDER_HINT : undefined;
}
