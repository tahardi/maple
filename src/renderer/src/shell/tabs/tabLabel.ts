import type { TabState } from '@shared/types/tabs/tabState';

export function tabLabel(tab: Pick<TabState, 'kind' | 'cardKey'>): string {
  if (tab.cardKey !== null) {
    return tab.cardKey;
  }
  return { vault: 'Vaults', planner: 'Planner', card: 'Planner', beta: 'Vibes', general: 'Sessions' }[tab.kind];
}
