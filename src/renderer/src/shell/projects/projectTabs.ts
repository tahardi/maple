import type { TabState } from '@shared/types/tabs/tabState';

export function projectTabs(tabs: readonly TabState[], projectKey: unknown): TabState[] {
  return tabs.filter((tab) => tab.projectKey === projectKey && tab.kind !== 'vault');
}
