import type { PrInfo } from '@shared/types/github/prInfo';
import { prBadge, type PrBadge } from './prBadge';

const WORST_FIRST = ['Conflicts', 'Checks failing', 'Checks running', 'Needs you', 'Ready to merge'];

export function worstBadge(prs: readonly PrInfo[]): PrBadge | null {
  const badges = prs.flatMap((pr) => prBadge(pr) ?? []);
  return badges.toSorted((a, b) => WORST_FIRST.indexOf(a.text) - WORST_FIRST.indexOf(b.text)).at(0) ?? null;
}
