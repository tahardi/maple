import type { FieldSpec } from './fieldSpec';
import { FieldInput } from './FieldInput';
import styles from '../SettingsDialog.module.css';

type Raw = Record<string, unknown>;

type RecordFieldsProps = { record: Raw; fields: readonly FieldSpec[]; onChange: (record: Raw) => void };

export function RecordFields({ record, fields, onChange }: RecordFieldsProps) {
  return (
    <div className={styles.fields}>
      {fields.map((field) => (
        <FieldInput
          key={field.key}
          field={field}
          value={record[field.key]}
          onChange={(value) => {
            const next = { ...record, [field.key]: value };
            onChange(Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)));
          }}
        />
      ))}
    </div>
  );
}
