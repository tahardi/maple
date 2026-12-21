import type { TriageMark } from '@shared/types/jira/triageMark';
import { useCallback, useEffect, useState } from 'react';

export type Triage = { rework: string[]; drop: string[]; reset: () => string };

export function useTriage(projectKey: string, openKeys: readonly string[]): Triage {
  const [plan, setPlan] = useState<string | null>(null);
  const [marks, setMarks] = useState<readonly TriageMark[]>([]);

  useEffect(() => {
    if (plan === null) {
      return;
    }
    return window.maple.session.onTriage(projectKey, (mark) => {
      if (mark.plan === plan) {
        setMarks((now) => [...now.filter((m) => m.key !== mark.key), mark]);
      }
    });
  }, [projectKey, plan]);

  const reset = useCallback(() => {
    const next = crypto.randomUUID().slice(0, 8);
    setPlan(next);
    setMarks([]);
    return next;
  }, []);
  const keys = (kind: TriageMark['kind']) =>
    marks.filter((m) => m.kind === kind && openKeys.includes(m.key)).map((m) => m.key);
  return { rework: keys('rework'), drop: keys('drop'), reset };
}
