import { isRecord } from '@main/util/isRecord';

type Raw = Record<string, unknown>;

function vaultsByName(settings: Raw): Map<string, Raw> {
  const vaults = Array.isArray(settings.vaults) ? settings.vaults.filter(isRecord) : [];
  return new Map(vaults.map((vault) => [String(vault.name), vault]));
}

function recallOn(settings: Raw): boolean {
  return !isRecord(settings.recall) || settings.recall.enabled !== false;
}

function vaultRisks(name: string, old: Raw | undefined, next: Raw): string[] {
  if (old === undefined) {
    return [`vault ${name} added`];
  }
  return [
    ...(next.path !== old.path ? [`path changed for ${name}`] : []),
    ...(next.shared === true && old.shared !== true ? [`shared turned on for ${name}`] : []),
    ...(next.recall !== false && old.recall === false ? [`recall turned on for ${name}`] : []),
  ];
}

export function anchorholdRisks(old: Raw, next: Raw): string[] {
  const before = vaultsByName(old);
  return [
    ...[...vaultsByName(next)].flatMap(([name, vault]) => vaultRisks(name, before.get(name), vault)),
    ...(next.db !== old.db ? ['index file moved'] : []),
    ...(recallOn(next) && !recallOn(old) ? ['recall turned on'] : []),
  ];
}
