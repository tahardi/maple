export type CleanupResult = { kind: 'removed'; branch: string } | { kind: 'skipped'; reason: string };
