import type { VaultNote } from '@shared/types/files/vaultNote';
import type { VaultInfo } from '@shared/types/vault/vaultInfo';
import { errorText } from '@shared/errors/errorText';
import { useCallback, useEffect, useState } from 'react';

type Listing = { vaults: VaultInfo[]; notes: VaultNote[]; written: string[]; error: string | null };

const EMPTY: Listing = { vaults: [], notes: [], written: [], error: null };

export function useVault(tabId: string, enabled: boolean): Listing & { refresh: () => void } {
  const [listing, setListing] = useState<Listing>(EMPTY);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    let live = true;
    const unsubscribe = window.maple.vault.onChanged(() => {
      setVersion((v) => v + 1);
    });
    void Promise.all([
      window.maple.vault.list().then(
        ({ vaults, notes }) => ({ vaults, notes, error: null }),
        (err: unknown) => ({ vaults: [], notes: [], error: errorText(err) }),
      ),
      window.maple.vault.written(tabId).catch((): string[] => []),
    ]).then(([list, written]) => {
      if (live) {
        setListing({ ...list, written });
      }
    });
    return () => {
      live = false;
      unsubscribe();
    };
  }, [tabId, enabled, version]);

  const refresh = useCallback(() => {
    setVersion((v) => v + 1);
  }, []);

  return { ...listing, refresh };
}
