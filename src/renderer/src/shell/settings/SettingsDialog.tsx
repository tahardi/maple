import { useEffect, useRef, useState } from 'react';
import { errorText } from '@shared/errors/errorText';
import { DEFAULT_ACTIONS } from '@shared/prompts/defaultActions';
import { Button } from '../blocks/Button';
import { Dialog } from '../blocks/Dialog';
import { Notice } from '../blocks/Notice';
import { AnchorholdSettings } from './anchorhold/AnchorholdSettings';
import { ListEditor } from './fields/ListEditor';
import { SettingsGroup } from './SettingsGroup';
import { RecordFields } from './fields/RecordFields';
import { ACTION_FIELDS, MAPLE_SECTIONS, REMOTE_FIELDS, SETTING_GROUPS, TRANSCRIBER_FIELDS } from './settingGroups';
import { ANCHORHOLD_SECTIONS } from './anchorhold/anchorholdFields';
import { SettingsNav, type NavGroup } from './SettingsNav';
import { sectionId } from './sectionId';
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

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const [draft, setDraft] = useState<Raw | null>(null);
  const [anchorhold, setAnchorhold] = useState<Raw | null>(null);
  const [anchorholdError, setAnchorholdError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reindexing, setReindexing] = useState(false);
  const [saving, setSaving] = useState(false);
  const loaded = useRef({ maple: '', anchorhold: '' });
  const scroller = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<string | null>(null);

  const navGroups: NavGroup[] = [
    { heading: 'Maple', titles: [...SETTING_GROUPS.map((g) => g.title), ...Object.values(MAPLE_SECTIONS)] },
    {
      heading: 'Anchorhold',
      titles: anchorhold !== null ? Object.values(ANCHORHOLD_SECTIONS) : anchorholdError !== null ? ['Anchorhold'] : [],
    },
  ];
  const titles = navGroups.flatMap((g) => g.titles);

  const pick = (title: string) => {
    setActive(title);
    document.getElementById(sectionId(title))?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const track = () => {
    const box = scroller.current;
    if (box === null) {
      return;
    }
    if (box.scrollTop + box.clientHeight >= box.scrollHeight - 4) {
      setActive(titles.at(-1) ?? null);
      return;
    }
    const top = box.getBoundingClientRect().top;
    const passed = titles.filter((t) => {
      const el = document.getElementById(sectionId(t));
      return el !== null && el.getBoundingClientRect().top - top <= 24;
    });
    setActive(passed.at(-1) ?? titles.at(0) ?? null);
  };

  useEffect(() => {
    void window.maple.config.raw().then((result) => {
      loaded.current.maple = JSON.stringify(result.raw);
      setDraft(result.raw);
      setError(result.error);
    });
    void window.maple.config.anchorhold().then((result) => {
      loaded.current.anchorhold = JSON.stringify(result.raw);
      setAnchorhold(result.raw);
      setAnchorholdError(result.error);
    });
  }, []);

  const saveAll = async (maple: Raw) => {
    if (JSON.stringify(maple) !== loaded.current.maple) {
      const failed = await window.maple.config.save(maple);
      if (failed !== null) {
        return failed;
      }
      loaded.current.maple = JSON.stringify(maple);
    }
    if (anchorhold !== null && JSON.stringify(anchorhold) !== loaded.current.anchorhold) {
      const saved = await window.maple.config.saveAnchorhold(anchorhold);
      if (saved.error !== null) {
        return saved.error;
      }
      loaded.current.anchorhold = JSON.stringify(anchorhold);
      if (saved.reindex) {
        setReindexing(true);
        return null;
      }
    }
    onClose();
    return null;
  };

  const save = async (maple: Raw) => {
    setError(null);
    setSaving(true);
    try {
      setError(await saveAll(maple));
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
          <div className={styles.layout}>
            <SettingsNav groups={navGroups} active={active ?? titles.at(0) ?? null} onPick={pick} />
            <div className={styles.scroll} ref={scroller} onScroll={track}>
              {SETTING_GROUPS.map((group) => (
                <SettingsGroup key={group.title} title={group.title} about={group.about}>
                  <RecordFields record={draft} fields={group.fields} onChange={setDraft} />
                </SettingsGroup>
              ))}
              <SettingsGroup
                title={MAPLE_SECTIONS.projects}
                about="Add and remove projects under File > Projects…, or Manage projects… in the project menu."
              />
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
                badge="Asks for your password"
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
                about="Where Maple runs Claude sessions. Leave it empty only when Maple runs them on this computer. Applies after restart."
                badge="Asks for your password"
              >
                <RecordFields
                  record={isRecord(draft.remote) ? draft.remote : {}}
                  fields={REMOTE_FIELDS}
                  onChange={(remote) => {
                    setDraft(Object.keys(remote).length === 0 ? without(draft, 'remote') : { ...draft, remote });
                  }}
                />
              </SettingsGroup>
              {anchorhold !== null ? (
                <AnchorholdSettings settings={anchorhold} onChange={setAnchorhold} />
              ) : (
                anchorholdError !== null && (
                  <SettingsGroup title="Anchorhold" about="Maple could not read Anchorhold's settings.">
                    <Notice tone="warning">{anchorholdError}</Notice>
                  </SettingsGroup>
                )
              )}
            </div>
          </div>
          {error !== null && <Notice tone="danger">{error}</Notice>}
          {reindexing && (
            <Notice tone="info">
              Saved. Anchorhold is re-indexing in the background; new notes show up as it goes.
            </Notice>
          )}
          <div className={styles.buttons}>
            <button type="button" onClick={onClose}>
              {reindexing ? 'Close' : 'Cancel'}
            </button>
            <Button label="Save and reload" type="submit" variant="primary" busy={saving} busyLabel="Saving…" />
          </div>
        </form>
      )}
    </Dialog>
  );
}
