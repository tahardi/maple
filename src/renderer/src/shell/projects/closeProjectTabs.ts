import { useMaple } from '../../store';
import { projectTabs } from './projectTabs';

export async function closeProjectTabs(projectKey: unknown): Promise<void> {
  const { tabs } = window.maple;
  const { cards } = await tabs.startQueue();
  await Promise.all(cards.filter((card) => card.projectKey === projectKey).map((card) => tabs.unqueue(card.cardKey)));
  await Promise.all(projectTabs(useMaple.getState().tabs, projectKey).map((tab) => tabs.close(tab.id, true)));
}
