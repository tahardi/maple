import type { Fetched } from '@shared/types/app/fetched';
import type { ReviewDrafts } from '@shared/types/reviews/reviewDrafts';
import { useEffect, useState } from 'react';
import { errorText } from '@shared/errors/errorText';

const EMPTY: Fetched<ReviewDrafts> = { data: null, error: null, fetchedAt: null };

export function useReviewDrafts(tabId: string): Fetched<ReviewDrafts> {
  const [drafts, setDrafts] = useState<Fetched<ReviewDrafts>>(EMPTY);
  const [version, setVersion] = useState(0);

  useEffect(
    () =>
      window.maple.findings.onChanged(() => {
        setVersion((v) => v + 1);
      }),
    [],
  );

  useEffect(() => {
    let live = true;
    window.maple.findings.drafts(tabId).then(
      (result) => {
        if (live) {
          setDrafts(result);
        }
      },
      (err: unknown) => {
        if (live) {
          setDrafts({ data: null, error: errorText(err), fetchedAt: null });
        }
      },
    );
    return () => {
      live = false;
    };
  }, [tabId, version]);

  return drafts;
}
