export type SettingField = {
  key: string;
  label: string;
  kind: 'number' | 'boolean' | 'text';
  restart?: boolean;
};

export type SettingSection = { key: string; label: string; sensitive: boolean; restart?: boolean };

export const SETTING_FIELDS: readonly SettingField[] = [
  { key: 'notifications', label: 'Desktop notifications', kind: 'boolean' },
  { key: 'worktreesDir', label: 'Worktrees folder', kind: 'text', restart: true },
  { key: 'maxWorking', label: 'Most cards working at once', kind: 'number' },
  { key: 'startAtOnce', label: 'Cards started at once', kind: 'number' },
  { key: 'startGapSeconds', label: 'Seconds between starts', kind: 'number' },
  { key: 'maxLoadPerCore', label: 'Highest load per core before pausing starts', kind: 'number' },
  { key: 'minFreeMegabytes', label: 'Free memory needed to start (MB)', kind: 'number' },
  { key: 'backgroundWaitMinutes', label: 'Minutes to wait on background work before stopping', kind: 'number' },
  { key: 'eventKeepDays', label: 'Days of events to keep', kind: 'number' },
  { key: 'eventMaxMegabytes', label: 'Largest events folder (MB)', kind: 'number' },
  { key: 'stateBackups', label: 'State backups to keep', kind: 'number', restart: true },
];

export const SETTING_SECTIONS: readonly SettingSection[] = [
  { key: 'projects', label: 'Projects', sensitive: false },
  { key: 'actions', label: 'Card action buttons', sensitive: false },
  { key: 'transcribers', label: 'Dictation transcribers', sensitive: true },
  { key: 'remote', label: 'VM connection', sensitive: true, restart: true },
];
