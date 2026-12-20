import { useEffect, useState, type ReactNode } from 'react';
import { errorText } from '@shared/errors/errorText';
import { DEFAULT_ACTIONS } from '@shared/prompts/defaultActions';
import { Badge } from '../blocks/Badge';
import { Button } from '../blocks/Button';
import { Dialog } from '../blocks/Dialog';
import { Notice } from '../blocks/Notice';
import { ListEditor } from './ListEditor';
import { RecordFields } from './RecordFields';
import { ACTION_FIELDS, REMOTE_FIELDS, SETTING_GROUPS, TRANSCRIBER_FIELDS } from './settingGroups';
import styles from './SettingsDialog.module.css';

type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function records(value: unknown): Raw[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

function without(raw: Raw, key: string): Raw {
  return Object.fromEntries(Object.entries(raw).filter(([k]) => k !== key));
}

function Group({
  title,
  about,
  sensitive,
  children,
}: {
  title: string;
  about: ReactNode;
  sensitive?: boolean;
  children?: ReactNode;
}) {
  return (
    <section className={styles.group}>
      <h3>
        {title} {sensitive === true && <Badge tone="warning">Asks for your password</Badge>}
      </h3>
      <p className={styles.note}>{about}</p>
      {children}
    </section>
  );
}

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const [draft, setDraft] = useState<Raw | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void window.maple.config.raw().then((result) => {
      setDraft(result.raw);
      setError(result.error);
    });
  }, []);

  const save = async (next: Raw) => {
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

  return (
    <Dialog title="Settings" onClose={onClose}>
      {draft === null ? (
        error === null ? (
          <p>Loading settings…</p>
        ) : (
          <Notice tone="danger">{error}</Notice>
        )
      ) : (
        <form
          className={styles.form}
          onSubmit={(e) => {
            e.preventDefault();
            void save(draft);
          }}
        >
          <div className={styles.scroll}>
            {SETTING_GROUPS.map((group) => (
              <Group key={group.title} title={group.title} about={group.about}>
                <RecordFields record={draft} fields={group.fields} onChange={setDraft} />
              </Group>
            ))}
            <Group title="Projects" about="Add and remove projects under File > Projects…, or Manage projects… in the project menu." />
            <Group
              title="Card buttons"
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
            </Group>
            <Group
              title="Dictation"
              about="Programs that turn your voice into text. Each one runs whisper-cli with a model file."
              sensitive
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
            </Group>
            <Group
              title="VM connection"
              about="Where Maple runs Claude sessions. Leave it empty only when Maple runs them on this computer. Applies after restart."
              sensitive
            >
              <RecordFields
                record={isRecord(draft.remote) ? draft.remote : {}}
                fields={REMOTE_FIELDS}
                onChange={(remote) => {
                  setDraft(Object.keys(remote).length === 0 ? without(draft, 'remote') : { ...draft, remote });
                }}
              />
            </Group>
          </div>
          {error !== null && <Notice tone="danger">{error}</Notice>}
          <div className={styles.buttons}>
            <button type="button" onClick={onClose}>
              Cancel
            </button>
            <Button label="Save and reload" type="submit" variant="primary" busy={saving} busyLabel="Saving…" />
          </div>
        </form>
      )}
    </Dialog>
  );
}
