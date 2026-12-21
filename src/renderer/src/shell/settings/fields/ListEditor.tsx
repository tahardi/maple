import { useState } from 'react';
import { Button } from '../../blocks/Button';
import type { FieldSpec } from './fieldSpec';
import { RecordFields } from './RecordFields';
import styles from '../SettingsDialog.module.css';

type Raw = Record<string, unknown>;

type ListEditorProps = {
  items: readonly Raw[];
  fields: readonly FieldSpec[];
  noun: string;
  newItem: Raw;
  onChange: (items: Raw[]) => void;
};

function itemTitle(item: Raw, fields: readonly FieldSpec[], fallback: string): string {
  const texts = fields.map((field) => item[field.key]);
  return texts.find((value): value is string => typeof value === 'string' && value.trim() !== '') ?? fallback;
}

export function ListEditor({ items, fields, noun, newItem, onChange }: ListEditorProps) {
  const [ids, setIds] = useState(() => items.map(() => crypto.randomUUID()));

  return (
    <>
      {items.length === 0 && <p className={styles.note}>{`No ${noun}s yet.`}</p>}
      {items.map((item, i) => {
        const title = itemTitle(item, fields, `New ${noun} ${String(i + 1)}`);
        return (
          <div key={ids[i]} role="group" aria-label={title} className={styles.item}>
            <div className={styles.itemHead}>
              <strong>{title}</strong>
              <Button
                label="Remove"
                ariaLabel={`Remove ${title}`}
                onClick={() => {
                  setIds(ids.filter((_, j) => j !== i));
                  onChange(items.filter((_, j) => j !== i));
                }}
              />
            </div>
            <RecordFields
              record={item}
              fields={fields}
              onChange={(next) => {
                onChange(items.map((old, j) => (j === i ? next : old)));
              }}
            />
          </div>
        );
      })}
      <div>
        <Button
          label={`Add ${noun}`}
          onClick={() => {
            setIds([...ids, crypto.randomUUID()]);
            onChange([...items, newItem]);
          }}
        />
      </div>
    </>
  );
}
