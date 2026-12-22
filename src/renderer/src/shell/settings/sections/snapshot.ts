import { isRecord } from './records';

export function snapshot(raw: Record<string, unknown> | null): string {
  return JSON.stringify(raw ?? {}, (_key, value: unknown) =>
    isRecord(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value,
  );
}
