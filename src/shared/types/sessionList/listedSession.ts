export type ListedSession = {
  sessionId: string;
  name: string;
  startedAt: number;
  tabId: string | null;
  closedAt: number | null;
};
