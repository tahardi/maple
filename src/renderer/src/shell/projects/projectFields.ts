import type { FieldSpec } from '../settings/fields/fieldSpec';

export const PROJECT_FIELDS: readonly FieldSpec[] = [
  { key: 'name', label: 'Name', kind: 'text', placeholder: 'Anchorhold' },
  { key: 'jiraKey', label: 'Jira key', kind: 'text', placeholder: 'ANCR' },
  { key: 'jiraBoardId', label: 'Jira board ID', kind: 'number', placeholder: '42' },
  { key: 'repo', label: 'GitHub repo', kind: 'text', placeholder: 'owner/name' },
  {
    key: 'plannerDir',
    label: 'Planner folder',
    kind: 'folder',
    placeholder: '~/Documents/code/anchorhold',
    hint: "Where the project's planner session runs.",
  },
  {
    key: 'otherRepos',
    label: 'Other repos',
    kind: 'list',
    placeholder: 'owner/name, owner/name',
    hint: 'Optional. Repos a card may also change, separated by commas.',
  },
];

export const REQUIRED_FIELDS = ['name', 'jiraKey', 'jiraBoardId', 'repo', 'plannerDir'] as const;
