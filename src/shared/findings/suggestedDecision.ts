import type { DecisionInput } from '@shared/types/findings/decisionInput';
import type { Finding } from '@shared/types/findings/finding';

export function suggestedDecision(finding: Finding): DecisionInput | null {
  if (finding.decision !== null || finding.applied !== null || finding.recommend === undefined) {
    return null;
  }
  const { decision, why } = finding.recommend;
  return { kind: decision, reason: decision === 'accept-risk' ? why : null };
}
