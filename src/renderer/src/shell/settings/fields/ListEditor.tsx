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

function itemTitle(item: Raw, noun: string, index: number): string {
  const first = Object.values(item).find((v) => typeof v === 'string' && v.trim() !== '');
  return typeof first === 'string' ? first : `New ${noun} ${String(index + 1)}`;
}

export function ListEditor({ items, fields, noun, newItem, onChange }: ListEditorProps) {
  const [ids, setIds] = useState(() => items.map(() => crypto.randomUUID()));

  return (
    <>
      {items.length === 0 && <p className={styles.note}>{`No ${noun}s yet.`}</p>}
      {items.map((item, i) => (
        <div key={ids[i]} className={styles.item} aria-label={itemTitle(item, noun, i)} role="group">
          <div className={styles.itemHead}>
            <strong>{itemTitle(item, noun, i)}</strong>
            <Button
              label="Remove"
              ariaLabel={`Remove ${itemTitle(item, noun, i)}`}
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
      ))}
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
