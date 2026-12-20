import { useId, useState } from 'react';
import type { FieldSpec } from './fieldSpec';
import { PathInput } from './PathInput';
import styles from '../SettingsDialog.module.css';

function format(value: unknown): string {
  if (Array.isArray(value)) {
    return value.join(', ');
  }
  return typeof value === 'number' || typeof value === 'string' ? String(value) : '';
}

function parse(field: FieldSpec, text: string): unknown {
  const trimmed = text.trim();
  if (trimmed === '') {
    return undefined;
  }
  if (field.kind === 'number') {
    return Number(trimmed);
  }
  if (field.kind === 'list') {
    return trimmed
      .split(',')
      .map((part) => part.trim())
      .filter((part) => part !== '');
  }
  return trimmed;
}

type FieldInputProps = { field: FieldSpec; value: unknown; onChange: (value: unknown) => void };

export function FieldInput({ field, value, onChange }: FieldInputProps) {
  const [text, setText] = useState(() => format(value));
  const id = useId();
  const note = field.restart === true ? 'Applies after restart' : (field.hint ?? null);

  if (field.kind === 'boolean') {
    return (
      <label className={styles.check}>
        <input
          type="checkbox"
          checked={value !== false}
          onChange={(e) => {
            onChange(e.target.checked);
          }}
        />
        {field.label}
      </label>
    );
  }
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{field.label}</label>
      {field.kind === 'file' || field.kind === 'folder' ? (
        <PathInput
          id={id}
          kind={field.kind}
          label={field.label}
          placeholder={field.placeholder}
          text={text}
          onText={(next) => {
            setText(next);
            onChange(parse(field, next));
          }}
        />
      ) : field.multiline === true ? (
        <textarea
          id={id}
          rows={3}
          spellCheck={false}
          placeholder={field.placeholder}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            onChange(parse(field, e.target.value));
          }}
        />
      ) : (
        <input
          id={id}
          type={field.kind === 'number' ? 'number' : 'text'}
          step="any"
          spellCheck={false}
          placeholder={field.placeholder}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            onChange(parse(field, e.target.value));
          }}
        />
      )}
      {note !== null && <span className={styles.note}>{note}</span>}
    </div>
  );
}
