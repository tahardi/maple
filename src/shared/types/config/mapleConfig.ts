import type { ProjectConfig } from './projectConfig';
import type { ActionConfig } from './actionConfig';
import type { RemoteConfig } from './remoteConfig';
import type { TranscriberConfig } from './transcriberConfig';

export type MapleConfig = {
  worktreesDir: string;
  notifications: boolean;
  backgroundWaitMinutes: number;
  limitRetryMinutes: number;
  limitGiveUpHours: number;
  eventKeepDays: number;
  eventMaxMegabytes: number;
  stateBackups: number;
  startAtOnce: number;
  startGapSeconds: number;
  maxWorking: number;
  maxLoadPerCore: number;
  minFreeMegabytes: number;
  projects: ProjectConfig[];
  actions: ActionConfig[];
  remote: RemoteConfig | null;
  transcribers: TranscriberConfig[];
};
