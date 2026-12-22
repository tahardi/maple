import { DEFAULT_ACTIONS } from '@shared/prompts/defaultActions';
import { ListEditor } from '../fields/ListEditor';
import { RecordFields } from '../fields/RecordFields';
import { isRecord, records } from './records';
import { ACTION_FIELDS, MAPLE_SECTIONS, REMOTE_FIELDS, TRANSCRIBER_FIELDS } from '../settingGroups';
import { SettingsGroup } from '../SettingsGroup';

type Raw = Record<string, unknown>;

const NEEDS_PROOF = 'Asks for your password and a YubiKey touch';

function withRemote(draft: Raw, inherited: Raw, remote: Raw): Raw {
  if (REMOTE_FIELDS.some(({ key }) => remote[key] != null)) {
    return { ...draft, remote };
  }
  if (isRecord(inherited.remote)) {
    return { ...draft, remote: null };
  }
  return Object.fromEntries(Object.entries(draft).filter(([key]) => key !== 'remote'));
}

type MapleSectionsProps = { draft: Raw; inherited: Raw; onChange: (draft: Raw) => void };

export function MapleSections({ draft, inherited, onChange }: MapleSectionsProps) {
  const shown: Raw = { actions: DEFAULT_ACTIONS, ...inherited, ...draft };
  return (
    <>
      <SettingsGroup
        title={MAPLE_SECTIONS.buttons}
        about={
          <>
            Buttons above a card's Claude pane. Clicking one types its prompt into that card's session. In a prompt,{' '}
            <code>{'{key}'}</code> becomes the card's key, like MPL-12, and <code>{'{pr}'}</code> becomes its pull
            request number, or nothing when it has none.
          </>
        }
      >
        <ListEditor
          items={records(shown.actions)}
          fields={ACTION_FIELDS}
          noun="button"
          newItem={{}}
          onChange={(actions) => {
            onChange({ ...draft, actions });
          }}
        />
      </SettingsGroup>
      <SettingsGroup
        title={MAPLE_SECTIONS.dictation}
        about="Programs that turn your voice into text. Each one runs whisper-cli with a model file."
        badge={NEEDS_PROOF}
      >
        <ListEditor
          items={records(shown.transcribers)}
          fields={TRANSCRIBER_FIELDS}
          noun="transcriber"
          newItem={{ kind: 'whisper-cli' }}
          onChange={(transcribers) => {
            onChange({ ...draft, transcribers });
          }}
        />
      </SettingsGroup>
      <SettingsGroup
        title={MAPLE_SECTIONS.vm}
        about={
          'Where Maple runs Claude sessions. Leave it empty only when Maple runs them on this computer. ' +
          'Applies after restart.'
        }
        badge={NEEDS_PROOF}
      >
        <RecordFields
          record={isRecord(shown.remote) ? shown.remote : {}}
          fields={REMOTE_FIELDS}
          onChange={(remote) => {
            onChange(withRemote(draft, inherited, remote));
          }}
        />
      </SettingsGroup>
    </>
  );
}
