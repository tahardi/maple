import { useEffect, useRef, useState } from 'react';
import { errorText } from '@shared/errors/errorText';
import { DEFAULT_ACTIONS } from '@shared/prompts/defaultActions';
import { Button } from '../blocks/Button';
import { Dialog } from '../blocks/Dialog';
import { Notice } from '../blocks/Notice';
import { ActiveSection } from './activeSection';
import { ListEditor } from './fields/ListEditor';
import { RecordFields } from './fields/RecordFields';
import { ACTION_FIELDS, MAPLE_SECTIONS, REMOTE_FIELDS, SETTING_GROUPS, TRANSCRIBER_FIELDS } from './settingGroups';
import { SettingsGroup } from './SettingsGroup';
import { SettingsNav, type NavGroup } from './SettingsNav';
import styles from './SettingsDialog.module.css';

type Raw = Record<string, unknown>;

const NAV_GROUPS: readonly NavGroup[] = [
  { heading: 'Maple', titles: [...SETTING_GROUPS.map((group) => group.title), ...Object.values(MAPLE_SECTIONS)] },
];

const NEEDS_PASSWORD = 'Asks for your password';

function isRecord(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function records(value: unknown): Raw[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function withRemote(draft: Raw, remote: Raw): Raw {
  if (REMOTE_FIELDS.some(({ key }) => remote[key] != null)) {
    return { ...draft, remote };
  }
  return Object.fromEntries(Object.entries(draft).filter(([key]) => key !== 'remote'));
}

function snapshot(raw: Raw | null): string {
  return JSON.stringify(Object.entries(raw ?? {}).sort(([a], [b]) => a.localeCompare(b)));
}

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const [draft, setDraft] = useState<Raw | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [active, setActive] = useState(SETTING_GROUPS[0].title);
  const loaded = useRef('');

  useEffect(() => {
    void window.maple.config.raw().then((result) => {
      loaded.current = snapshot(result.raw);
      setDraft(result.raw);
      setError(result.error);
    });
  }, []);

  const save = async (next: Raw) => {
    if (snapshot(next) === loaded.current) {
      onClose();
      return;
    }
    setError(null);
    setSaving(true);
    try {
      const failed = await window.maple.config.save(next);
      if (failed === null) {
        onClose();
      } else {
        setError(failed);
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  if (draft === null) {
    return (
      <Dialog title="Settings" onClose={onClose}>
        {error === null ? <p>Loading settings…</p> : <Notice tone="danger">{error}</Notice>}
        <div className={styles.buttons}>
          <Button label="Close" onClick={onClose} />
        </div>
      </Dialog>
    );
  }

  return (
    <Dialog title="Settings" onClose={onClose} busy={saving}>
      <form
        className={styles.form}
        onSubmit={(e) => {
          e.preventDefault();
          void save(draft);
        }}
      >
        <div className={styles.layout}>
          <SettingsNav groups={NAV_GROUPS} active={active} onPick={setActive} />
          <div key={active} className={styles.scroll}>
            <ActiveSection.Provider value={active}>
              {SETTING_GROUPS.map((group) => (
                <SettingsGroup key={group.title} title={group.title} about={group.about}>
                  <RecordFields record={draft} fields={group.fields} onChange={setDraft} />
                </SettingsGroup>
              ))}
              <SettingsGroup
                title={MAPLE_SECTIONS.buttons}
                about={
                  <>
                    Buttons above a card's Claude pane. Clicking one types its prompt into that card's session.{' '}
                    <code>{'{key}'}</code> in a prompt becomes the card's key, like MPL-12.
                  </>
                }
              >
                <ListEditor
                  items={'actions' in draft ? records(draft.actions) : DEFAULT_ACTIONS}
                  fields={ACTION_FIELDS}
                  noun="button"
                  newItem={{}}
                  onChange={(actions) => {
                    setDraft({ ...draft, actions });
                  }}
                />
              </SettingsGroup>
              <SettingsGroup
                title={MAPLE_SECTIONS.dictation}
                about="Programs that turn your voice into text. Each one runs whisper-cli with a model file."
                badge={NEEDS_PASSWORD}
              >
                <ListEditor
                  items={records(draft.transcribers)}
                  fields={TRANSCRIBER_FIELDS}
                  noun="transcriber"
                  newItem={{ kind: 'whisper-cli' }}
                  onChange={(transcribers) => {
                    setDraft({ ...draft, transcribers });
                  }}
                />
              </SettingsGroup>
              <SettingsGroup
                title={MAPLE_SECTIONS.vm}
                about={
                  'Where Maple runs Claude sessions. Leave it empty only when Maple runs them on this computer. ' +
                  'Applies after restart.'
                }
                badge={NEEDS_PASSWORD}
              >
                <RecordFields
                  record={isRecord(draft.remote) ? draft.remote : {}}
                  fields={REMOTE_FIELDS}
                  onChange={(remote) => {
                    setDraft(withRemote(draft, remote));
                  }}
                />
              </SettingsGroup>
            </ActiveSection.Provider>
          </div>
        </div>
        {error !== null && <Notice tone="danger">{error}</Notice>}
        <div className={styles.buttons}>
          <Button
            label="Cancel"
            onClick={onClose}
            disabled={saving}
            reason={saving ? 'Wait for the save to finish' : null}
          />
          <Button label="Save and reload" type="submit" variant="primary" busy={saving} busyLabel="Saving…" />
        </div>
      </form>
    </Dialog>
  );
}
