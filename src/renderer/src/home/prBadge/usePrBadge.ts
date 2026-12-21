import { useEffect, useState } from 'react';
import { prBadge, type PrBadge } from './prBadge';

const REFRESH_MS = 60_000;

export function usePrBadge(tabId: string | null): PrBadge | null {
  const [loaded, setLoaded] = useState<{ tabId: string; badge: PrBadge | null } | null>(null);

  useEffect(() => {
    if (tabId === null) {
      return;
    }
    let live = true;
    const load = () => {
      window.maple.pr
        .get(tabId)
        .then((pr) => {
          if (live) {
            setLoaded({ tabId, badge: pr.data === null ? null : prBadge(pr.data) });
          }
        })
        .catch(() => undefined);
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      live = false;
      clearInterval(timer);
    };
  }, [tabId]);

  return loaded?.tabId === tabId ? loaded.badge : null;
}
