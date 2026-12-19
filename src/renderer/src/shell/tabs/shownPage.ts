import { isListed } from '@shared/sessionList/isListed';
import type { ListKind } from '@shared/types/sessionList/listKind';
import type { TabState } from '@shared/types/tabs/tabState';

export function shownPage(
  tabs: readonly TabState[],
  activeTabId: string | null,
  page: ListKind | null,
): ListKind | null {
  const kind = tabs.find((t) => t.id === activeTabId)?.kind;
  return kind !== undefined && isListed(kind) ? kind : page;
}
