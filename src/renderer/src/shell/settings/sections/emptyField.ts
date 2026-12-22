import { itemTitle } from '../fields/itemTitle';
import { ACTION_FIELDS, MAPLE_SECTIONS, REMOTE_FIELDS, SETTING_GROUPS, TRANSCRIBER_FIELDS } from '../settingGroups';
import { isRecord, records } from './records';

type Raw = Record<string, unknown>;

const LISTS = [
  { key: 'actions', section: MAPLE_SECTIONS.buttons, fields: ACTION_FIELDS, noun: 'button' },
  { key: 'transcribers', section: MAPLE_SECTIONS.dictation, fields: TRANSCRIBER_FIELDS, noun: 'transcriber' },
];

function places(config: Raw) {
  return [
    ...SETTING_GROUPS.map(({ title, fields }) => ({ where: title, path: '', record: config, fields })),
    ...LISTS.flatMap(({ key, section, fields, noun }) =>
      records(config[key]).map((record, i) => ({
        where: `${section}: ${itemTitle(record, fields, noun, i)}`,
        path: `${key}.${String(i)}.`,
        record,
        fields,
      })),
    ),
    {
      where: MAPLE_SECTIONS.vm,
      path: 'remote.',
      record: isRecord(config.remote) ? config.remote : {},
      fields: REMOTE_FIELDS,
    },
  ];
}

export function emptyField(error: string, config: Raw): string | null {
  for (const { where, path, record, fields } of places(config)) {
    const field = fields.find(
      ({ key }) => record[key] === undefined && error.startsWith(`saving config: ${path}${key}: `),
    );
    if (field !== undefined) {
      return `${where} needs a value for ${field.label}`;
    }
  }
  return null;
}
