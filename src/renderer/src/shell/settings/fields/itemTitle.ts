import type { FieldSpec } from './fieldSpec';

export function itemTitle(
  item: Record<string, unknown>,
  fields: readonly FieldSpec[],
  noun: string,
  index: number,
): string {
  const texts = fields.map((field) => item[field.key]);
  const first = texts.find((value): value is string => typeof value === 'string' && value.trim() !== '');
  return first ?? `New ${noun} ${String(index + 1)}`;
}
