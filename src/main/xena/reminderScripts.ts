import { isRecord } from '@main/util/isRecord';

const SETTINGS = /^settings$/iu;
const SCRIPT = /^jira_script$/iu;

function valuesOf(value: unknown, key: RegExp): unknown[] {
  return isRecord(value)
    ? Object.entries(value)
        .filter(([name]) => key.test(name))
        .map(([, found]) => found)
    : [];
}

export function reminderScripts(inventory: unknown): string {
  const scripts = valuesOf(inventory, SETTINGS).flatMap((settings) => valuesOf(settings, SCRIPT));
  return JSON.stringify(scripts.filter((script) => script !== '' && script !== null));
}
