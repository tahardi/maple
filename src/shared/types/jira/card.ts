import type { JiraStatus } from './jiraStatus';
import type { Epic } from './epic';
import type { Assignee } from './assignee';

export type Blocker = { key: string; status: JiraStatus };

export type Card = {
  key: string;
  summary: string;
  status: JiraStatus;
  points: number | null;
  labels: string[];
  blockedBy: Blocker[];
  epic: Epic | null;
  assignee: Assignee | null;
  descriptionMd: string;
  url: string;
};
