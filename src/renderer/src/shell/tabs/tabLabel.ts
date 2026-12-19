import type { TabState } from '@shared/types/tabs/tabState';

export function tabLabel(tab: Pick<TabState, 'kind' | 'cardKey'>): string {
  if (tab.cardKey !== null) {
    return tab.cardKey;
  }
  return { vault: 'Vault', planner: 'Planner', card: 'Planner', beta: 'Vibe', general: 'Sessions' }[tab.kind];
}
