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
        kind: 'text',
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
