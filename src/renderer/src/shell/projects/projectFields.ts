import type { FieldSpec } from '../settings/fields/fieldSpec';

export const PROJECT_FIELDS: readonly FieldSpec[] = [
  { key: 'name', required: true, label: 'Name', kind: 'text', placeholder: 'Maple' },
  { key: 'jiraKey', required: true, label: 'Jira key', kind: 'text', placeholder: 'MPL' },
  { key: 'jiraBoardId', required: true, label: 'Jira board ID', kind: 'number', placeholder: '1' },
  { key: 'repo', required: true, label: 'GitHub repo', kind: 'text', placeholder: 'owner/name' },
  {
    key: 'plannerDir',
    required: true,
    label: 'Planner folder',
    kind: 'folder',
    placeholder: '~/Documents/code/maple',
  },
  {
    key: 'otherRepos',
    label: 'Other repos',
    kind: 'list',
    placeholder: 'owner/name, owner/other',
    hint: 'Separate repos with commas',
  },
];
