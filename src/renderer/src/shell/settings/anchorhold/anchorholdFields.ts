import type { FieldSpec } from '../fields/fieldSpec';

export const VAULT_FIELDS: readonly FieldSpec[] = [
  { key: 'name', label: 'Name', kind: 'text', placeholder: 'personal', hint: 'Lowercase letters, digits and hyphens' },
  { key: 'path', label: 'Folder', kind: 'folder', placeholder: '~/Documents/notes' },
  { key: 'shared', label: 'Shared with others', kind: 'boolean' },
  { key: 'recall', label: 'Read into prompts automatically', kind: 'boolean' },
];

export const RECALL_FIELDS: readonly FieldSpec[] = [
  { key: 'enabled', label: 'Read matching notes into prompts', kind: 'boolean' },
  { key: 'notice', label: 'Name each note added to a prompt', kind: 'boolean' },
  { key: 'agents', label: "Also add notes to helper agents' tasks", kind: 'boolean' },
  { key: 'min_similarity', label: 'Lowest match score to include (0 to 1)', kind: 'number', placeholder: '0.45' },
];

export const SEARCH_FIELDS: readonly FieldSpec[] = [
  { key: 'default_limit', label: 'Results per search', kind: 'number', placeholder: '8' },
];

export const INDEX_FIELDS: readonly FieldSpec[] = [
  {
    key: 'exclude',
    label: 'Folders to skip, comma separated',
    kind: 'list',
    placeholder: '.obsidian, .trash, .git',
  },
];

export const DB_FIELDS: readonly FieldSpec[] = [
  { key: 'db', label: 'Index file', kind: 'file', placeholder: '~/.local/state/anchorhold/index.db' },
];

export const ANCHORHOLD_SECTIONS = {
  vaults: 'Anchorhold vaults',
  recall: 'Anchorhold recall',
  index: 'Anchorhold index and search',
} as const;
