import type { Fetched } from '@shared/types/app/fetched';
import type { FindingsFile } from '@shared/types/findings/findingsFile';

export function findingsLabel(findings: Fetched<FindingsFile>): string | null {
  if (findings.error !== null) {
    return "Findings can't be read";
  }
  const total = findings.data?.findings.length ?? 0;
  return total === 0 ? null : `Findings (${String(total)})`;
}
