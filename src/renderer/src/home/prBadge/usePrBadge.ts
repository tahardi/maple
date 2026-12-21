import { useEffect, useState } from 'react';
import { prBadge, type PrBadge } from './prBadge';
import { worstBadge } from './worstBadge';

const REFRESH_MS = 60_000;

async function readBadge(tabId: string): Promise<PrBadge | null> {
  const open = await window.maple.pr.open(tabId);
  if (open.length > 0) {
    return worstBadge(open);
  }
  const { data } = await window.maple.pr.get(tabId);
  return data === null ? null : prBadge(data);
}

export function usePrBadge(tabId: string | null): PrBadge | null {
  const [loaded, setLoaded] = useState<{ tabId: string; badge: PrBadge | null } | null>(null);

  useEffect(() => {
    if (tabId === null) {
      return;
    }
    let live = true;
    const load = () => {
      readBadge(tabId)
        .then((badge) => {
          if (live) {
            setLoaded({ tabId, badge });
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
