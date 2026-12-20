import type { FolderBadge } from '@renderer/card/viewer/tree/folderBadge';
import type { VaultInfo } from '@shared/types/vault/vaultInfo';

export function vaultBadges(vaults: readonly VaultInfo[]): ReadonlyMap<string, readonly FolderBadge[]> {
  const badges = new Map<string, readonly FolderBadge[]>();
  for (const vault of vaults) {
    const own: FolderBadge[] = [
      ...(vault.shared ? [{ label: 'Shared', tone: 'warning' } as const] : []),
      ...(vault.recall ? [] : [{ label: 'No recall', tone: 'neutral' } as const]),
    ];
    if (own.length > 0) {
      badges.set(vault.name, own);
    }
  }
  return badges;
}
