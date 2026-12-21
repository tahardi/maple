import type { FieldSpec } from '../fields/fieldSpec';

export const AUDIT_FIELDS: readonly FieldSpec[] = [
  {
    key: 'vault',
    required: true,
    label: 'Notes vault to check',
    kind: 'folder',
    placeholder: '~/Documents/obsidian-vault',
  },
  {
    key: 'claude_code_version',
    required: true,
    label: 'Claude Code version to expect',
    kind: 'text',
    placeholder: '2.1.319',
  },
  {
    key: 'min_ubuntu_version',
    required: true,
    label: 'Oldest Ubuntu version allowed',
    kind: 'text',
    placeholder: '26.04',
  },
  {
    key: 'gh_scopes',
    required: true,
    label: 'GitHub CLI scopes allowed, comma separated',
    kind: 'list',
    placeholder: 'repo, read:org',
  },
  {
    key: 'extra_listeners',
    label: 'Other listening addresses allowed, comma separated',
    kind: 'list',
    placeholder: '0.0.0.0:41641',
  },
  { key: 'check_timeout_seconds', label: 'Seconds each check may take', kind: 'number', placeholder: '120' },
];

export const BACKUP_FIELDS: readonly FieldSpec[] = [
  { key: 'mount', required: true, label: 'Backup drive folder', kind: 'folder', placeholder: '/media/backup' },
];

export const REMINDER_FIELDS: readonly FieldSpec[] = [
  { key: 'warn_days', label: 'Days of warning before a key is due', kind: 'number', placeholder: '14' },
  { key: 'jira_project', label: 'Jira project for reminder cards', kind: 'text', placeholder: 'XENA' },
  {
    key: 'jira_script',
    label: 'Jira helper script',
    kind: 'file',
    placeholder: '~/.claude/skills/card/scripts/jira.py',
  },
  { key: 'retry_attempts', label: 'Tries to file a reminder card', kind: 'number', placeholder: '6' },
  { key: 'retry_wait_seconds', label: 'Seconds between tries', kind: 'number', placeholder: '10' },
];

export const KEY_FIELDS: readonly FieldSpec[] = [
  { key: 'name', required: true, label: 'Name', kind: 'text', placeholder: 'github-app-key' },
  { key: 'service', required: true, label: 'Service', kind: 'text', placeholder: 'github' },
  { key: 'owner', label: 'Owner', kind: 'text', placeholder: 'taylor' },
  { key: 'scope', label: 'What it can do', kind: 'text' },
  { key: 'stored', required: true, label: 'Where it is kept', kind: 'text', placeholder: 'secrets:github-app-key' },
  {
    key: 'rotated',
    required: true,
    label: 'Last rotated',
    kind: 'text',
    placeholder: '2026-11-04T00:00:00Z',
    hint: 'A date and time, not just a date',
  },
  { key: 'rotation_days', label: 'Rotate every this many days (0 for never)', kind: 'number', placeholder: '90' },
  { key: 'can_spend', label: 'Can spend money', kind: 'boolean' },
  { key: 'spend_cap', label: 'Spending cap', kind: 'text' },
  { key: 'rotate', required: true, label: 'How to rotate it', kind: 'text', multiline: true },
];

export const GITHUB_FIELDS: readonly FieldSpec[] = [
  { key: 'app_id', required: true, label: 'App ID', kind: 'number' },
  { key: 'installation_id', required: true, label: 'Installation ID', kind: 'number' },
  { key: 'repos', label: 'Repos the VM token covers, comma separated', kind: 'list', placeholder: 'maple, xena' },
];

export const XENA_SECTIONS = {
  vm: 'Xena VM',
  setup: 'Xena VM setup',
  audit: 'Xena audit',
  backup: 'Xena backup',
  inventory: 'Xena key reminders',
  'github-app': 'Xena GitHub App',
} as const;
