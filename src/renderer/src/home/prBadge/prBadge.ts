import type { PrInfo } from '@shared/types/github/prInfo';
import type { Tone } from '@renderer/shell/blocks/tone';

export type PrBadge = { tone: Tone; text: string };

export function prBadge(pr: PrInfo): PrBadge | null {
  if (pr.state === 'MERGED') {
    return { tone: 'success', text: 'Merged' };
  }
  if (pr.state !== 'OPEN') {
    return null;
  }
  if (pr.mergeable === 'CONFLICTING') {
    return { tone: 'danger', text: 'Conflicts' };
  }
  if (pr.checks.failed > 0) {
    return { tone: 'danger', text: 'Checks failing' };
  }
  if (pr.checks.pending > 0) {
    return { tone: 'info', text: 'Checks running' };
  }
  if (pr.needsTaylor !== null) {
    return { tone: 'warning', text: 'Needs you' };
  }
  return { tone: 'success', text: 'Ready to merge' };
}
