import type { ListKind } from '@shared/types/sessionList/listKind';
import type { TabKind } from '@shared/types/tabs/tabState';

export function isListed(kind: TabKind): kind is ListKind {
  return kind === 'vibe' || kind === 'general';
}
