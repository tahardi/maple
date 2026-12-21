import type { ChannelKind } from './mapleApi';
import type { Assignee } from '../types/jira/assignee';
import type { BacklogGroup } from '../types/jira/backlogGroup';
import type { Filed } from '../types/jira/filed';
import type { Report } from '../types/jira/report';
import type { Sprint } from '../types/jira/sprint';
import type { Fetched } from '../types/app/fetched';

export type JiraApi = {
  sprint(projectKey: string): Promise<Fetched<Sprint>>;
  backlog(projectKey: string): Promise<Fetched<BacklogGroup[]>>;
  people(projectKey: string): Promise<Fetched<Assignee[]>>;
  me(): Promise<string | null>;
  moveToSprint(sprintId: number, keys: readonly string[]): Promise<void>;
  deleteCards(keys: readonly string[]): Promise<void>;
  closeCards(keys: readonly string[]): Promise<void>;
  newCard(projectKey: string, card: { summary: string; note: string }): Promise<Filed>;
  report(report: Report): Promise<Filed>;
};

export const JIRA_CHANNELS = {
  sprint: 'invoke',
  backlog: 'invoke',
  people: 'invoke',
  me: 'invoke',
  moveToSprint: 'invoke',
  deleteCards: 'invoke',
  closeCards: 'invoke',
  newCard: 'invoke',
  report: 'invoke',
} as const satisfies { [M in keyof JiraApi]: ChannelKind };
