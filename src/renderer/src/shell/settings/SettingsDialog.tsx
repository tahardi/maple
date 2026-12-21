import { useEffect, useRef, useState } from 'react';
import { errorText } from '@shared/errors/errorText';
import { Button } from '../blocks/Button';
import { Dialog } from '../blocks/Dialog';
import { Notice } from '../blocks/Notice';
import { ActiveSection } from './activeSection';
import type { FieldSpec } from './fields/fieldSpec';
import { RecordFields } from './fields/RecordFields';
import { MapleSections } from './sections/MapleSections';
import { emptyField } from './sections/emptyField';
import { isRecord } from './sections/records';
import { MAPLE_SECTIONS, SETTING_GROUPS } from './settingGroups';
import { SettingsGroup } from './SettingsGroup';
import { SettingsNav, type NavGroup } from './SettingsNav';
import styles from './SettingsDialog.module.css';

type Raw = Record<string, unknown>;

const NAV_GROUPS: readonly NavGroup[] = [
  { heading: 'Maple', titles: [...SETTING_GROUPS.map((group) => group.title), ...Object.values(MAPLE_SECTIONS)] },
];

const VM_FOLDER_HINT = "This is a folder in the VM, but suggestions and Browse… show this computer's folders";

function shownField(field: FieldSpec, inherited: Raw, hasVm: boolean): FieldSpec {
  const value = inherited[field.key];
  return {
    ...field,
    required: field.required === true && value === undefined,
    placeholder: typeof value === 'string' || typeof value === 'number' ? String(value) : field.placeholder,
    hint: hasVm && field.key === 'worktreesDir' ? VM_FOLDER_HINT : field.hint,
  };
}

function snapshot(raw: Raw | null): string {
  return JSON.stringify(Object.entries(raw ?? {}).sort(([a], [b]) => a.localeCompare(b)));
}

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const [draft, setDraft] = useState<Raw | null>(null);
  const [inherited, setInherited] = useState<Raw>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [active, setActive] = useState(SETTING_GROUPS[0].title);
  const loaded = useRef('');

  useEffect(() => {
    void window.maple.config.raw().then((result) => {
      loaded.current = snapshot(result.raw);
      setDraft(result.raw);
      setInherited(result.inherited ?? {});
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
        const empty = emptyField(failed, { ...inherited, ...next });
        setError(empty === null ? failed : `saving config: ${empty}`);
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

  const hasVm = isRecord('remote' in draft ? draft.remote : inherited.remote);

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
                  <RecordFields
                    record={draft}
                    fields={group.fields.map((field) => shownField(field, inherited, hasVm))}
                    onChange={setDraft}
                  />
                </SettingsGroup>
              ))}
              <MapleSections draft={draft} inherited={inherited} onChange={setDraft} />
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
