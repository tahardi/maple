import { Notice } from '../../blocks/Notice';
import { ListEditor } from '../fields/ListEditor';
import { RecordFields } from '../fields/RecordFields';
import { SettingsGroup } from '../SettingsGroup';
import { XENA_FILES, type XenaFile } from '@shared/types/xena/xenaFile';
import type { XenaSettings } from '@shared/types/xena/xenaSettings';
import { AUDIT_FIELDS, BACKUP_FIELDS, GITHUB_FIELDS, KEY_FIELDS, REMINDER_FIELDS, XENA_SECTIONS } from './xenaFields';

type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

type XenaSettingsGroupsProps = {
  files: XenaSettings['files'];
  drafts: Partial<Record<XenaFile, Raw>>;
  onChange: (file: XenaFile, settings: Raw) => void;
};

const ABOUT: Record<XenaFile, string> = {
  audit: 'What the nightly audit expects to find on this computer.',
  backup: 'Where the nightly backup writes its encrypted archives.',
  inventory: 'When Xena files a card to remind you that a key or token is due for rotation.',
  'github-app': 'The GitHub App that gives the VM its hourly repo token. Saving restarts the token service.',
};

export function XenaSettingsGroups({ files, drafts, onChange }: XenaSettingsGroupsProps) {
  const body = (file: XenaFile, draft: Raw) => {
    const set = (next: Raw) => {
      onChange(file, next);
    };
    switch (file) {
      case 'audit':
        return <RecordFields record={draft} fields={AUDIT_FIELDS} onChange={set} />;
      case 'backup':
        return <RecordFields record={draft} fields={BACKUP_FIELDS} onChange={set} />;
      case 'github-app':
        return <RecordFields record={draft} fields={GITHUB_FIELDS} onChange={set} />;
      case 'inventory':
        return (
          <>
            <RecordFields
              record={isRecord(draft.settings) ? draft.settings : {}}
              fields={REMINDER_FIELDS}
              onChange={(settings) => {
                set({ ...draft, settings });
              }}
            />
            <ListEditor
              items={Array.isArray(draft.entries) ? draft.entries.filter(isRecord) : []}
              fields={KEY_FIELDS}
              noun="key"
              newItem={{ can_spend: false }}
              onChange={(entries) => {
                set({ ...draft, entries });
              }}
            />
          </>
        );
    }
  };

  return (
    <>
      {XENA_FILES.map((file) => {
        const shown = files[file];
        const draft = drafts[file];
        return (
          <SettingsGroup
            key={file}
            title={XENA_SECTIONS[file]}
            about={ABOUT[file]}
            badge={file === 'github-app' ? 'Asks for YubiKey touches' : undefined}
          >
            {shown?.exists === false && <Notice tone="info">No settings file yet. Saving creates it.</Notice>}
            {shown?.exists === true && shown.error !== null && <Notice tone="danger">{shown.error}</Notice>}
            {draft !== undefined && body(file, draft)}
          </SettingsGroup>
        );
      })}
    </>
  );
}
