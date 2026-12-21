import { useEffect, useRef, useState } from 'react';
import { errorText } from '@shared/errors/errorText';
import type { AnchorholdSaved } from '@shared/types/config/anchorholdSaved';
import type { RawConfig } from '@shared/types/config/rawConfig';
import { XENA_FILES } from '@shared/types/xena/xenaFile';
import type { XenaSettings } from '@shared/types/xena/xenaSettings';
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
import { snapshot } from './sections/snapshot';
import { vmFolderHint } from './sections/vmFolderHint';
import { MAPLE_SECTIONS, SETTING_GROUPS } from './settingGroups';
import { SettingsGroup } from './SettingsGroup';
import { SettingsNav, type NavGroup } from './SettingsNav';
import { useXenaSettings } from './xena/useXenaSettings';
import { XENA_SECTIONS } from './xena/xenaFields';
import { XenaSettingsGroups } from './xena/XenaSettingsGroups';
import { XenaVmControls } from './xena/XenaVmControls';
import { XenaGuardrailsView } from './xena/XenaGuardrailsView';
import styles from './SettingsDialog.module.css';

type Raw = Record<string, unknown>;

const ANCHORHOLD = 'Anchorhold';

const MAPLE_NAV: NavGroup = {
  heading: 'Maple',
  titles: [...SETTING_GROUPS.map((group) => group.title), ...Object.values(MAPLE_SECTIONS)],
};

function anchorholdNav(anchorhold: RawConfig | null): readonly NavGroup[] {
  if (anchorhold === null) {
    return [];
  }
  const titles = anchorhold.raw === null ? [ANCHORHOLD] : Object.values(ANCHORHOLD_SECTIONS);
  return [{ heading: ANCHORHOLD, titles }];
}

function xenaNav(files: XenaSettings['files'] | null): readonly NavGroup[] {
  if (files === null) {
    return [];
  }
  const shown = XENA_FILES.filter((file) => files[file] !== undefined);
  return [
    { heading: 'Xena', titles: [XENA_SECTIONS.vm, XENA_SECTIONS.setup, ...shown.map((file) => XENA_SECTIONS[file])] },
  ];
}

const POSSESSIVES = new Intl.ListFormat('en');

function partlySaved(saved: readonly string[], name: string, error: string): string {
  return saved.length === 0 ? error : `${POSSESSIVES.format(saved)} settings are saved, but ${name} are not: ${error}`;
}

function shownField(field: FieldSpec, inherited: Raw, folderHint: string | undefined): FieldSpec {
  const value = inherited[field.key];
  return {
    ...field,
    required: field.required === true && value === undefined,
    placeholder: typeof value === 'string' || typeof value === 'number' ? String(value) : field.placeholder,
    hint: field.key === 'worktreesDir' ? folderHint : field.hint,
  };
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
  const xena = useXenaSettings();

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

  const saveAll = async (next: Raw): Promise<AnchorholdSaved> => {
    const saved = snapshot(next) === loaded.current.maple ? [] : ["Maple's"];
    const failed = await saveMaple(next);
    if (failed !== null) {
      return { error: failed, reindex: false };
    }
    for (const file of xena.changed()) {
      const name = `${XENA_SECTIONS[file]}'s`;
      const refused = await xena.save(file);
      if (refused !== null) {
        return { error: partlySaved(saved, name, refused), reindex: false };
      }
      saved.push(name);
    }
    const { error: refused, reindex } = await saveAnchorhold(anchorhold?.raw ?? null);
    return { error: refused === null ? null : partlySaved(saved, "Anchorhold's", refused), reindex };
  };

  const save = async (next: Raw) => {
    setError(null);
    setReindexing(false);
    setSaving(true);
    try {
      const saved = await saveAll(next);
      setError(saved.error);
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

  const folderHint = vmFolderHint({ ...inherited, ...draft });
  const readOnly = active === XENA_SECTIONS.vm || active === XENA_SECTIONS.setup;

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
          <SettingsNav
            groups={[MAPLE_NAV, ...anchorholdNav(anchorhold), ...xenaNav(xena.files)]}
            active={active}
            onPick={setActive}
          />
          <div key={active} className={styles.scroll} inert={saving}>
            <ActiveSection.Provider value={active}>
              {SETTING_GROUPS.map((group) => (
                <SettingsGroup key={group.title} title={group.title} about={group.about}>
                  <RecordFields
                    record={draft}
                    fields={group.fields.map((field) => shownField(field, inherited, folderHint))}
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
              {xena.files !== null && (
                <>
                  <SettingsGroup
                    title={XENA_SECTIONS.vm}
                    about="Update, start or stop the VM. Updating asks for your password; starting asks for a YubiKey touch."
                  >
                    <XenaVmControls />
                  </SettingsGroup>
                  <SettingsGroup
                    title={XENA_SECTIONS.setup}
                    about="Read only. These change only through a reviewed Xena pull request, then make install."
                  >
                    <XenaGuardrailsView />
                  </SettingsGroup>
                  <XenaSettingsGroups
                    files={xena.files}
                    drafts={xena.drafts}
                    onChange={(file, settings) => {
                      setReindexing(false);
                      xena.edit(file, settings);
                    }}
                  />
                </>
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
            label={reindexing || readOnly ? 'Close' : 'Cancel'}
            onClick={onClose}
            disabled={saving}
            reason={saving ? 'Wait for the save to finish' : null}
          />
          {!readOnly && (
            <Button label="Save and reload" type="submit" variant="primary" busy={saving} busyLabel="Saving…" />
          )}
        </div>
      </form>
    </Dialog>
  );
}
