import { useEffect, useState } from 'react';

export function useMe(): string | null {
  const [me, setMe] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    window.maple.jira.me().then(
      (accountId) => {
        if (live) {
          setMe(accountId);
        }
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);

  return me;
}
