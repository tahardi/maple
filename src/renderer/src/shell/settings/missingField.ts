import type { FieldSpec } from './fields/fieldSpec';
import { itemTitle } from './fields/itemTitle';
import { isRecord, records } from './records';
import { ACTION_FIELDS, MAPLE_SECTIONS, REMOTE_FIELDS, TRANSCRIBER_FIELDS } from './settingGroups';

type Raw = Record<string, unknown>;

function firstEmpty(record: Raw, fields: readonly FieldSpec[]): FieldSpec | undefined {
  return fields.find(({ key, required }) => {
    const value = record[key];
    return required === true && (typeof value !== 'string' || value.trim() === '');
  });
}

export function missingField(draft: Raw): string | null {
  const lists = [
    { section: MAPLE_SECTIONS.buttons, items: records(draft.actions), fields: ACTION_FIELDS, noun: 'button' },
    {
      section: MAPLE_SECTIONS.dictation,
      items: records(draft.transcribers),
      fields: TRANSCRIBER_FIELDS,
      noun: 'transcriber',
    },
  ];
  for (const { section, items, fields, noun } of lists) {
    for (const [i, item] of items.entries()) {
      const empty = firstEmpty(item, fields);
      if (empty !== undefined) {
        return `${section}: ${itemTitle(item, fields, noun, i)} needs a value for ${empty.label}`;
      }
    }
  }
  const empty = isRecord(draft.remote) ? firstEmpty(draft.remote, REMOTE_FIELDS) : undefined;
  return empty === undefined ? null : `${MAPLE_SECTIONS.vm} needs a value for ${empty.label}`;
}
