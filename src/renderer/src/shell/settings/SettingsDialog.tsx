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
import { ActiveSection } from './activeSection';
import { XenaSettingsGroups } from './xena/XenaSettingsGroups';
import { XenaVmControls } from './xena/XenaVmControls';
import { XenaGuardrailsView } from './xena/XenaGuardrailsView';
import { XENA_SECTIONS } from './xena/xenaFields';
import { XENA_FILES, type XenaFile } from '@shared/types/xena/xenaFile';
import type { XenaSettings } from '@shared/types/xena/xenaSettings';
import styles from './SettingsDialog.module.css';

type Raw = Record<string, unknown>;

function isRecord(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function records(value: unknown): Raw[] {
  return Array.isArray(value) ? value.filter(isRecord) : [];
}

type XenaDrafts = Partial<Record<XenaFile, Raw>>;

function xenaDraftsOf(settings: XenaSettings): XenaDrafts {
  return Object.fromEntries(
    XENA_FILES.flatMap((file) => {
      const shown = settings.files[file];
      if (shown === undefined) {
        return [];
      }
      if (!shown.exists) {
        return [[file, {}]];
      }
      return shown.settings === null ? [] : [[file, shown.settings]];
    }),
  );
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
  const [xena, setXena] = useState<XenaSettings | null>(null);
  const [xenaDrafts, setXenaDrafts] = useState<XenaDrafts>({});
  const loaded = useRef<{ maple: string; anchorhold: string; xena: Partial<Record<XenaFile, string>> }>({
    maple: '',
    anchorhold: '',
    xena: {},
  });
  const scroller = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<string | null>(null);

  const navGroups: NavGroup[] = [
    { heading: 'Maple', titles: [...SETTING_GROUPS.map((g) => g.title), ...Object.values(MAPLE_SECTIONS)] },
    {
      heading: 'Anchorhold',
      titles: anchorhold !== null ? Object.values(ANCHORHOLD_SECTIONS) : anchorholdError !== null ? ['Anchorhold'] : [],
    },
    {
      heading: 'Xena',
      titles:
        xena === null || xena.error !== null
          ? []
          : [
              XENA_SECTIONS.vm,
              XENA_SECTIONS.setup,
              ...XENA_FILES.filter((f) => xena.files[f] !== undefined).map((f) => XENA_SECTIONS[f]),
            ],
    },
  ];
  const titles = navGroups.flatMap((g) => g.titles);

  const current = active !== null && titles.includes(active) ? active : (titles.at(0) ?? null);

  const pick = (title: string) => {
    setActive(title);
    if (scroller.current !== null) {
      scroller.current.scrollTop = 0;
    }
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
    void window.maple.xena.settings().then((result) => {
      const drafts = xenaDraftsOf(result);
      loaded.current.xena = Object.fromEntries(Object.entries(drafts).map(([f, d]) => [f, JSON.stringify(d)]));
      setXena(result);
      setXenaDrafts(drafts);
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
    for (const file of XENA_FILES) {
      const draft = xenaDrafts[file];
      if (draft !== undefined && JSON.stringify(draft) !== loaded.current.xena[file]) {
        const failed = await window.maple.xena.saveSettings(file, draft);
        if (failed !== null) {
          return failed;
        }
        loaded.current.xena[file] = JSON.stringify(draft);
      }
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
            <SettingsNav groups={navGroups} active={current} onPick={pick} />
            <div className={styles.scroll} ref={scroller}>
              <ActiveSection.Provider value={current}>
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
                {xena !== null && xena.error === null && (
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
                      drafts={xenaDrafts}
                      onChange={(file, settings) => {
                        setXenaDrafts((d) => ({ ...d, [file]: settings }));
                      }}
                    />
                  </>
                )}
              </ActiveSection.Provider>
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
