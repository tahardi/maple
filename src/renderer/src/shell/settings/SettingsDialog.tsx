import { useEffect, useRef, useState } from 'react';
import { errorText } from '@shared/errors/errorText';
import type { AnchorholdSaved } from '@shared/types/config/anchorholdSaved';
import type { RawConfig } from '@shared/types/config/rawConfig';
import { Button } from '../blocks/Button';
import { Dialog } from '../blocks/Dialog';
import { Notice } from '../blocks/Notice';
import { ActiveSection } from './activeSection';
import { ANCHORHOLD_SECTIONS } from './anchorhold/anchorholdFields';
import { AnchorholdSettings } from './anchorhold/AnchorholdSettings';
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

const ANCHORHOLD = 'Anchorhold';

const MAPLE_NAV: NavGroup = {
  heading: 'Maple',
  titles: [...SETTING_GROUPS.map((group) => group.title), ...Object.values(MAPLE_SECTIONS)],
};

function navGroups(anchorhold: RawConfig | null): readonly NavGroup[] {
  if (anchorhold === null) {
    return [MAPLE_NAV];
  }
  const titles = anchorhold.raw === null ? [ANCHORHOLD] : Object.values(ANCHORHOLD_SECTIONS);
  return [MAPLE_NAV, { heading: ANCHORHOLD, titles }];
}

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
  return JSON.stringify(raw ?? {}, (_key, value: unknown) =>
    isRecord(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value,
  );
}

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const [draft, setDraft] = useState<Raw | null>(null);
  const [inherited, setInherited] = useState<Raw>({});
  const [anchorhold, setAnchorhold] = useState<RawConfig | null>(null);
  const [reindexing, setReindexing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [active, setActive] = useState(SETTING_GROUPS[0].title);
  const loaded = useRef({ maple: '', anchorhold: '' });

  useEffect(() => {
    void window.maple.config.raw().then((result) => {
      loaded.current.maple = snapshot(result.raw);
      setDraft(result.raw);
      setInherited(result.inherited ?? {});
      setError(result.error);
    });
    void window.maple.config.anchorhold().then((result) => {
      loaded.current.anchorhold = snapshot(result.raw);
      setAnchorhold(result);
    });
  }, []);

  const saveMaple = async (next: Raw): Promise<string | null> => {
    if (snapshot(next) === loaded.current.maple) {
      return null;
    }
    const failed = await window.maple.config.save(next);
    if (failed === null) {
      loaded.current.maple = snapshot(next);
      return null;
    }
    const empty = emptyField(failed, { ...inherited, ...next });
    return empty === null ? failed : `saving config: ${empty}`;
  };

  const saveAnchorhold = async (next: Raw | null): Promise<AnchorholdSaved> => {
    if (next === null || snapshot(next) === loaded.current.anchorhold) {
      return { error: null, reindex: false };
    }
    const saved = await window.maple.config.saveAnchorhold(next);
    if (saved.error === null) {
      loaded.current.anchorhold = snapshot(next);
    }
    return saved;
  };

  const editMaple = (next: Raw) => {
    setReindexing(false);
    setDraft(next);
  };

  const editAnchorhold = (next: Raw) => {
    setReindexing(false);
    setAnchorhold({ raw: next, error: null });
  };

  const save = async (next: Raw) => {
    const mapleChanged = snapshot(next) !== loaded.current.maple;
    setError(null);
    setReindexing(false);
    setSaving(true);
    try {
      const failed = await saveMaple(next);
      const saved = failed === null ? await saveAnchorhold(anchorhold?.raw ?? null) : { error: failed, reindex: false };
      setError(
        failed === null && saved.error !== null && mapleChanged
          ? `Maple's settings are saved, but Anchorhold's are not: ${saved.error}`
          : saved.error,
      );
      setReindexing(saved.reindex);
      if (saved.error === null && !saved.reindex) {
        onClose();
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
          <SettingsNav groups={navGroups(anchorhold)} active={active} onPick={setActive} />
          <div key={active} className={styles.scroll} inert={saving}>
            <ActiveSection.Provider value={active}>
              {SETTING_GROUPS.map((group) => (
                <SettingsGroup key={group.title} title={group.title} about={group.about}>
                  <RecordFields
                    record={draft}
                    fields={group.fields.map((field) => shownField(field, inherited, hasVm))}
                    onChange={editMaple}
                  />
                </SettingsGroup>
              ))}
              <MapleSections draft={draft} inherited={inherited} onChange={editMaple} />
              {anchorhold !== null && anchorhold.raw !== null && (
                <AnchorholdSettings settings={anchorhold.raw} onChange={editAnchorhold} />
              )}
              {anchorhold !== null && anchorhold.raw === null && (
                <SettingsGroup title={ANCHORHOLD} about="Maple could not read Anchorhold's settings.">
                  <Notice tone="warning">{anchorhold.error}</Notice>
                </SettingsGroup>
              )}
            </ActiveSection.Provider>
          </div>
        </div>
        {error !== null && <Notice tone="danger">{error}</Notice>}
        {reindexing && (
          <Notice tone="info">Saved. Anchorhold is re-indexing in the background; new notes show up as it goes.</Notice>
        )}
        <div className={styles.buttons}>
          <Button
            label={reindexing ? 'Close' : 'Cancel'}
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
