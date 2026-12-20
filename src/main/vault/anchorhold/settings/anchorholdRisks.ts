type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function vaults(settings: Raw): Map<string, Raw> {
  const list = Array.isArray(settings.vaults) ? settings.vaults.filter(isRecord) : [];
  return new Map(list.map((v) => [String(v.name), v]));
}

function recallOn(settings: Raw): boolean {
  return !isRecord(settings.recall) || settings.recall.enabled !== false;
}

export function anchorholdRisks(old: Raw, next: Raw): string[] {
  const before = vaults(old);
  const risks: string[] = [];
  for (const [name, vault] of vaults(next)) {
    const was = before.get(name);
    if (was === undefined) {
      risks.push(`vault ${name} added`);
      continue;
    }
    if (vault.path !== was.path) {
      risks.push(`path changed for ${name}`);
    }
    if (vault.shared === true && was.shared !== true) {
      risks.push(`shared turned on for ${name}`);
    }
    if (vault.recall !== false && was.recall === false) {
      risks.push(`recall turned on for ${name}`);
    }
  }
  if (recallOn(next) && !recallOn(old)) {
    risks.push('recall turned on');
  }
  return risks;
}
