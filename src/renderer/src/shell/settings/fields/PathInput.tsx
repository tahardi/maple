import { useEffect, useId, useRef, useState } from 'react';
import { errorText } from '@shared/errors/errorText';
import { Button } from '../../blocks/Button';
import { Notice } from '../../blocks/Notice';
import styles from '../SettingsDialog.module.css';

type PathInputProps = {
  id: string;
  kind: 'file' | 'folder';
  label: string;
  placeholder?: string;
  describedBy?: string;
  text: string;
  onText: (text: string) => void;
};

export function PathInput({ id, kind, label, placeholder, describedBy, text, onText }: PathInputProps) {
  const listId = useId();
  const [choices, setChoices] = useState<readonly string[]>([]);
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const asked = useRef(0);
  const latest = useRef<((text: string) => void) | null>(null);

  useEffect(() => {
    latest.current = onText;
    return () => {
      latest.current = null;
    };
  }, [onText]);

  const suggest = async (typed: string) => {
    asked.current += 1;
    const ask = asked.current;
    const found = await window.maple.config.pathChoices(typed).catch(() => []);
    if (ask === asked.current) {
      setChoices(found);
    }
  };

  const browse = async () => {
    setError(null);
    setPicking(true);
    try {
      const picked = await window.maple.config.pickPath(kind, text);
      if (picked !== null) {
        latest.current?.(picked);
      }
    } catch (err) {
      setError(errorText(err));
    } finally {
      setPicking(false);
    }
  };

  return (
    <>
      <div className={styles.path}>
        <input
          id={id}
          type="text"
          list={listId}
          maxLength={4096}
          spellCheck={false}
          placeholder={placeholder}
          aria-describedby={describedBy}
          value={text}
          onFocus={() => {
            void suggest(text);
          }}
          onChange={(e) => {
            onText(e.target.value);
            void suggest(e.target.value);
          }}
        />
        <datalist id={listId}>
          {choices.map((choice) => (
            <option key={choice} value={choice} />
          ))}
        </datalist>
        <Button
          label="Browse…"
          ariaLabel={`Browse for ${label}`}
          onClick={() => {
            void browse();
          }}
          busy={picking}
          busyLabel="Browsing…"
        />
      </div>
      {error !== null && <Notice tone="danger">{error}</Notice>}
    </>
  );
}
