import { ListEditor } from '../fields/ListEditor';
import { RecordFields } from '../fields/RecordFields';
import { SettingsGroup } from '../SettingsGroup';
import {
  ANCHORHOLD_SECTIONS,
  DB_FIELDS,
  INDEX_FIELDS,
  RECALL_FIELDS,
  SEARCH_FIELDS,
  VAULT_FIELDS,
} from './anchorholdFields';

type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function part(settings: Raw, key: string): Raw {
  const value = settings[key];
  return isRecord(value) ? value : {};
}

type AnchorholdSettingsProps = { settings: Raw; onChange: (settings: Raw) => void };

export function AnchorholdSettings({ settings, onChange }: AnchorholdSettingsProps) {
  const vaults = Array.isArray(settings.vaults) ? settings.vaults.filter(isRecord) : [];
  return (
    <>
      <SettingsGroup
        title={ANCHORHOLD_SECTIONS.vaults}
        about="The note folders Anchorhold indexes. The first private vault is where Claude saves notes."
        badge="Adding, moving, sharing or recalling asks for your password"
      >
        <ListEditor
          items={vaults}
          fields={VAULT_FIELDS}
          noun="vault"
          newItem={{ shared: false, recall: true }}
          onChange={(next) => {
            onChange({ ...settings, vaults: next });
          }}
        />
      </SettingsGroup>
      <SettingsGroup
        title={ANCHORHOLD_SECTIONS.recall}
        about="Notes that match what you type are read into Claude's prompts."
        badge="Turning recall on asks for your password"
      >
        <RecordFields
          record={part(settings, 'recall')}
          fields={RECALL_FIELDS}
          onChange={(recall) => {
            onChange({ ...settings, recall });
          }}
        />
      </SettingsGroup>
      <SettingsGroup
        title={ANCHORHOLD_SECTIONS.index}
        about="What Anchorhold skips, where it keeps its index, and how many results a search returns."
      >
        <RecordFields
          record={part(settings, 'index')}
          fields={INDEX_FIELDS}
          onChange={(index) => {
            onChange({ ...settings, index });
          }}
        />
        <RecordFields
          record={part(settings, 'search')}
          fields={SEARCH_FIELDS}
          onChange={(search) => {
            onChange({ ...settings, search });
          }}
        />
        <RecordFields record={settings} fields={DB_FIELDS} onChange={onChange} />
      </SettingsGroup>
    </>
  );
}
