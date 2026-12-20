import { useEffect, useState } from 'react';
import { errorText } from '@shared/errors/errorText';
import { Badge } from '../blocks/Badge';
import { Button } from '../blocks/Button';
import { Dialog } from '../blocks/Dialog';
import { Notice } from '../blocks/Notice';
import { SETTING_FIELDS, SETTING_SECTIONS, type SettingField } from './settingFields';
import styles from './SettingsDialog.module.css';

type Draft = Record<string, unknown>;

const RESTART_NOTE = 'Applies after restart';

function sectionTexts(raw: Draft): Record<string, string> {
  return Object.fromEntries(
    SETTING_SECTIONS.map(({ key }) => [key, key in raw ? JSON.stringify(raw[key], null, 2) : '']),
  );
}

function fieldText(draft: Draft, key: string): string {
  const value = draft[key];
  return typeof value === 'number' || typeof value === 'string' ? String(value) : '';
}

function withField(draft: Draft, field: SettingField, text: string): Draft {
  const rest = Object.fromEntries(Object.entries(draft).filter(([k]) => k !== field.key));
  if (text.trim() === '') {
    return rest;
  }
  return { ...rest, [field.key]: field.kind === 'number' ? Number(text) : text };
}

function merged(draft: Draft, texts: Record<string, string>): Draft {
  const out: Draft = Object.fromEntries(Object.entries(draft).filter(([k]) => !(k in texts)));
  for (const [key, text] of Object.entries(texts)) {
    if (text.trim() === '') {
      continue;
    }
    try {
      out[key] = JSON.parse(text);
    } catch (err) {
      throw new Error(`parsing ${key}: ${errorText(err)}`, { cause: err });
    }
  }
  return out;
}

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    void window.maple.config.raw().then((result) => {
      if (result.raw === null) {
        setError(result.error);
        return;
      }
      setDraft(result.raw);
      setTexts(sectionTexts(result.raw));
    });
  }, []);

  const save = async (current: Draft) => {
    setError(null);
    let next: Draft;
    try {
      next = merged(current, texts);
    } catch (err) {
      setError(errorText(err));
      return;
    }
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
          {SETTING_FIELDS.map((field) => (
            <label key={field.key} className={field.kind === 'boolean' ? styles.check : undefined}>
              {field.kind === 'boolean' ? (
                <input
                  type="checkbox"
                  checked={draft[field.key] !== false}
                  onChange={(e) => {
                    setDraft({ ...draft, [field.key]: e.target.checked });
                  }}
                />
              ) : null}
              <span>
                {field.label}
                {field.restart === true && <span className={styles.note}> · {RESTART_NOTE}</span>}
              </span>
              {field.kind === 'boolean' ? null : (
                <input
                  type={field.kind === 'number' ? 'number' : 'text'}
                  step="any"
                  placeholder="Default"
                  value={fieldText(draft, field.key)}
                  onChange={(e) => {
                    setDraft(withField(draft, field, e.target.value));
                  }}
                />
              )}
            </label>
          ))}
          {SETTING_SECTIONS.map((section) => (
            <label key={section.key}>
              <span>
                {section.label}
                {section.restart === true && <span className={styles.note}> · {RESTART_NOTE}</span>}{' '}
                {section.sensitive && <Badge tone="warning">Asks for your password</Badge>}
              </span>
              <textarea
                className={styles.json}
                spellCheck={false}
                rows={Math.min(14, Math.max(3, (texts[section.key] ?? '').split('\n').length))}
                value={texts[section.key] ?? ''}
                onChange={(e) => {
                  setTexts({ ...texts, [section.key]: e.target.value });
                }}
              />
            </label>
          ))}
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
