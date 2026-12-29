import type { XenaStatus } from '@shared/types/app/xenaStatus';

export function withVmLink(status: XenaStatus | null, problem: string | null, now: string): XenaStatus | null {
  if (problem === null) {
    return status;
  }

  return { ...status, red: true, reasons: [problem, ...(status?.reasons ?? [])], checkedAt: status?.checkedAt ?? now };
}
