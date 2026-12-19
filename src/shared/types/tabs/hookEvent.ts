export type HookEvent = {
  tabId: string;
  event: 'Stop' | 'Notification' | 'UserPromptSubmit' | 'SessionStart' | 'StopFailure';
  notificationType: string | null;
  backgroundTasks?: string[];
  crons?: number;
  sessionId?: string | null;
  source?: string | null;
  error?: string | null;
  errorDetails?: string | null;
};
