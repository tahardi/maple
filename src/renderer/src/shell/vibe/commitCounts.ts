import type { VibeMoves } from '@shared/types/app/vibeMoves';

function commits(n: number, repo: string, kind: string): string {
  return [String(n), kind, repo, n === 1 ? 'commit' : 'commits'].filter((word) => word !== '').join(' ');
}

export function commitCounts(counts: VibeMoves, kind = ''): string {
  return [
    ...(counts.maple > 0 ? [commits(counts.maple, 'Maple', kind)] : []),
    ...(counts.dotclaude > 0 ? [commits(counts.dotclaude, 'dotclaude', kind)] : []),
  ].join(' and ');
}
