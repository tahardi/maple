import type { FieldSpec } from './fields/fieldSpec';

export type SettingGroup = { title: string; about: string; fields: readonly FieldSpec[] };

export const SETTING_GROUPS: readonly SettingGroup[] = [
  {
    title: 'General',
    about: 'Where Maple keeps card worktrees, and whether it shows desktop notifications.',
    fields: [
      { key: 'notifications', label: 'Desktop notifications', kind: 'boolean' },
      {
        key: 'worktreesDir',
        label: 'Worktrees folder',
        kind: 'folder',
        required: true,
        restart: true,
      },
    ],
  },
  {
    title: 'Starting cards',
    about: 'How many card sessions run at once, and how carefully Maple starts new ones.',
    fields: [
      { key: 'maxWorking', label: 'Most cards working at once', kind: 'number', placeholder: '8' },
      { key: 'startAtOnce', label: 'Cards started together', kind: 'number', placeholder: '4' },
      { key: 'startGapSeconds', label: 'Seconds between starts', kind: 'number', placeholder: '90' },
      {
        key: 'maxLoadPerCore',
        label: 'Pause starts above this load per core',
        kind: 'number',
        placeholder: '0.8',
        step: 0.1,
      },
      {
        key: 'minFreeMegabytes',
        label: 'Free memory needed to start (MB)',
        kind: 'number',
        placeholder: '2048',
      },
      {
        key: 'backgroundWaitMinutes',
        label: 'Minutes to wait on background work before stopping',
        kind: 'number',
        placeholder: '10',
      },
      {
        key: 'limitRetryMinutes',
        label: 'Minutes between retries after a usage limit',
        kind: 'number',
        placeholder: '15',
      },
      {
        key: 'limitGiveUpHours',
        label: 'Hours to keep retrying after a usage limit',
        kind: 'number',
        placeholder: '3',
      },
    ],
  },
  {
    title: 'Storage',
    about: 'How much history Maple keeps in its config folder.',
    fields: [
      { key: 'eventKeepDays', label: 'Days of events to keep', kind: 'number', placeholder: '365', restart: true },
      {
        key: 'eventMaxMegabytes',
        label: 'Largest events folder (MB)',
        kind: 'number',
        placeholder: '200',
        restart: true,
      },
      { key: 'stateBackups', label: 'State backups to keep', kind: 'number', placeholder: '3', restart: true },
    ],
  },
];

export const MAPLE_SECTIONS = { buttons: 'Card buttons', dictation: 'Dictation', vm: 'VM connection' } as const;

export const ACTION_FIELDS: readonly FieldSpec[] = [
  { key: 'label', required: true, label: 'Button label', kind: 'text', placeholder: 'Address review' },
  { key: 'prompt', required: true, label: 'Prompt', kind: 'text', placeholder: '/card {key}', multiline: true },
];

export const TRANSCRIBER_FIELDS: readonly FieldSpec[] = [
  { key: 'name', required: true, label: 'Name', kind: 'text', placeholder: 'Whisper tiny' },
  {
    key: 'command',
    required: true,
    label: 'whisper-cli program',
    kind: 'file',
    placeholder: '/usr/local/bin/whisper-cli',
  },
  { key: 'model', required: true, label: 'Model file', kind: 'file', placeholder: '~/models/ggml-tiny.en.bin' },
  { key: 'ffmpeg', label: 'ffmpeg program', kind: 'file', placeholder: 'ffmpeg' },
  { key: 'timeoutSeconds', label: 'Timeout (seconds)', kind: 'number', placeholder: '120' },
];

export const REMOTE_FIELDS: readonly FieldSpec[] = [
  { key: 'host', required: true, label: 'VM address', kind: 'text', placeholder: '192.168.150.10' },
  { key: 'user', required: true, label: 'VM user', kind: 'text', placeholder: 'dev' },
  { key: 'keyPath', required: true, label: 'SSH key', kind: 'file', placeholder: '~/.ssh/id_ed25519_sk' },
  {
    key: 'knownHostsPath',
    required: true,
    label: 'Pinned host key file',
    kind: 'file',
    placeholder: '~/.config/xena/known_hosts',
  },
  { key: 'vaultSocket', label: 'Vault gateway socket', kind: 'file', placeholder: '~/.local/state/xena/vault.sock' },
];
