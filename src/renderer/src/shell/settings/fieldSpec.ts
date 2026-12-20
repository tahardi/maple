export type FieldSpec = {
  key: string;
  label: string;
  kind: 'text' | 'number' | 'boolean' | 'list';
  placeholder?: string;
  hint?: string;
  restart?: boolean;
  multiline?: boolean;
};
