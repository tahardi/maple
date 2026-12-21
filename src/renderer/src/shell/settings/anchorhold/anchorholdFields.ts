import type { FieldSpec } from '../fields/fieldSpec';

export const ANCHORHOLD_SECTIONS = {
  vaults: 'Anchorhold vaults',
  recall: 'Anchorhold recall',
  search: 'Anchorhold index and search',
} as const;

export const VAULT_FIELDS: readonly FieldSpec[] = [
  {
    key: 'name',
    required: true,
    label: 'Name',
    kind: 'text',
    placeholder: 'personal',
    hint: 'Lowercase letters, digits and hyphens',
  },
  { key: 'path', required: true, label: 'Folder', kind: 'folder', placeholder: '~/Documents/notes' },
  { key: 'shared', label: 'Shared with others', kind: 'boolean' },
  { key: 'recall', label: 'Read into prompts automatically', kind: 'boolean' },
];

export const RECALL_FIELDS: readonly FieldSpec[] = [
  { key: 'enabled', label: 'Read matching notes into prompts', kind: 'boolean' },
  { key: 'notice', label: 'Name each note added to a prompt', kind: 'boolean' },
  { key: 'agents', label: "Also add notes to helper agents' tasks", kind: 'boolean' },
  {
    key: 'min_similarity',
    label: 'Lowest match score to include (0 to 1)',
    kind: 'number',
    placeholder: '0.45',
    step: 0.05,
  },
];

export const INDEX_FIELDS: readonly FieldSpec[] = [
  {
    key: 'exclude',
    label: 'Folders to skip, comma separated',
    kind: 'list',
    placeholder: '.obsidian, .trash, .git, .smart-env',
  },
];

export const SEARCH_FIELDS: readonly FieldSpec[] = [
  { key: 'default_limit', label: 'Results per search', kind: 'number', placeholder: '8' },
];

export const DB_FIELDS: readonly FieldSpec[] = [
  { key: 'db', label: 'Index file', kind: 'file', placeholder: '~/.local/state/anchorhold/index.db' },
];
