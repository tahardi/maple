import type { TriageMark } from '@shared/types/jira/triageMark';
import { useCallback, useEffect, useState } from 'react';

export type Triage = { rework: string[]; drop: string[]; reset: () => void };

export function useTriage(projectKey: string, openKeys: readonly string[]): Triage {
  const [marks, setMarks] = useState<readonly TriageMark[]>([]);

  useEffect(
    () =>
      window.maple.session.onTriage(projectKey, (mark) => {
        setMarks((now) => [...now.filter((m) => m.key !== mark.key), mark]);
      }),
    [projectKey],
  );

  const reset = useCallback(() => {
    setMarks([]);
  }, []);
  const keys = (kind: TriageMark['kind']) =>
    marks.filter((m) => m.kind === kind && openKeys.includes(m.key)).map((m) => m.key);
  return { rework: keys('rework'), drop: keys('drop'), reset };
}
