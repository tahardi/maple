import { useEffect, useState } from 'react';
import { prBadge, type PrBadge } from './prBadge';

const REFRESH_MS = 60_000;

export function usePrBadge(tabId: string | null): PrBadge | null {
  const [badge, setBadge] = useState<PrBadge | null>(null);

  useEffect(() => {
    if (tabId === null) {
      return;
    }
    let disposed = false;
    const load = () => {
      void window.maple.pr
        .get(tabId)
        .then((pr) => {
          if (!disposed) {
            setBadge(pr.data === null ? null : prBadge(pr.data));
          }
        })
        .catch(() => undefined);
    };
    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, [tabId]);

  return tabId === null ? null : badge;
}
