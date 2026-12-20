import { useId, useRef, useState } from 'react';
import { Button } from '../../blocks/Button';
import styles from '../SettingsDialog.module.css';

type PathInputProps = {
  id: string;
  kind: 'file' | 'folder';
  label: string;
  placeholder?: string;
  text: string;
  onText: (text: string) => void;
};

export function PathInput({ id, kind, label, placeholder, text, onText }: PathInputProps) {
  const listId = useId();
  const [choices, setChoices] = useState<readonly string[]>([]);
  const asked = useRef(0);

  const suggest = (typed: string) => {
    const ask = ++asked.current;
    void window.maple.config.pathChoices(typed).then((found) => {
      if (ask === asked.current) {
        setChoices(found);
      }
    });
  };

  return (
    <div className={styles.path}>
      <input
        id={id}
        type="text"
        list={listId}
        spellCheck={false}
        placeholder={placeholder}
        value={text}
        onFocus={() => {
          suggest(text);
        }}
        onChange={(e) => {
          onText(e.target.value);
          suggest(e.target.value);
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
          void window.maple.config.pickPath(kind, text).then((picked) => {
            if (picked !== null) {
              onText(picked);
            }
          });
        }}
      />
    </div>
  );
}
