export type VaultRoot = { name: string; path: string; shared: boolean; exists: boolean };

export type Vaults = { vaults: VaultRoot[]; saveVault: string | null };
