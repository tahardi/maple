import type { VaultNote } from '../files/vaultNote';
import type { VaultInfo } from './vaultInfo';

export type VaultListing = { vaults: VaultInfo[]; notes: VaultNote[] };
