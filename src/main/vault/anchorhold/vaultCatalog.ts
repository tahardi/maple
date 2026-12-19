import { defaultRunner, type Runner } from '@main/app/preflight';
import { errorText } from '@shared/errors/errorText';
import { anchorholdVaults } from './anchorholdVaults';
import type { Vaults } from './vaults';

let last: { vaults: Vaults } | { error: string } | null = null;

export async function reloadVaults(run: Runner = defaultRunner): Promise<Vaults> {
  try {
    const vaults = await anchorholdVaults(run);
    last = { vaults };
    return vaults;
  } catch (err) {
    last = { error: errorText(err) };
    throw err;
  }
}

export function currentVaults(run: Runner = defaultRunner): Promise<Vaults> {
  return last !== null && 'vaults' in last ? Promise.resolve(last.vaults) : reloadVaults(run);
}

export function saveVaultDir(): string {
  if (last === null) {
    throw new Error('reading vaults: anchorhold has not been read yet');
  }
  if ('error' in last) {
    throw new Error(last.error);
  }
  const { vaults, saveVault } = last.vaults;
  const save = vaults.find((v) => v.name === saveVault);
  if (save === undefined) {
    throw new Error('reading vaults: anchorhold lists no private vault');
  }
  return save.path;
}
