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
  const noteId = useId();
  const notes = [
    field.required === true ? 'Required' : null,
    field.restart === true ? 'Applies after restart' : null,
    field.hint ?? null,
  ].filter((text) => text !== null);
  const note = notes.length === 0 ? null : notes.join('. ');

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

  const edit = (next: string) => {
    setText(next);
    onChange(parse(field, next));
  };
  const describedBy = note === null ? undefined : noteId;
  const shared = {
    id,
    spellCheck: false,
    placeholder: field.placeholder,
    value: text,
    'aria-describedby': describedBy,
  };
  return (
    <div className={styles.field}>
      <label htmlFor={id}>{field.label}</label>
      {field.kind === 'file' || field.kind === 'folder' ? (
        <PathInput
          id={id}
          kind={field.kind}
          label={field.label}
          placeholder={field.placeholder}
          describedBy={describedBy}
          text={text}
          onText={edit}
        />
      ) : field.multiline === true ? (
        <textarea
          {...shared}
          rows={3}
          onChange={(e) => {
            edit(e.target.value);
          }}
        />
      ) : (
        <input
          {...shared}
          type={field.kind === 'number' ? 'number' : 'text'}
          step={field.kind === 'number' ? 'any' : undefined}
          onChange={(e) => {
            edit(e.target.value);
          }}
        />
      )}
      {note !== null && (
        <span id={noteId} className={styles.note}>
          {note}
        </span>
      )}
    </div>
  );
}
