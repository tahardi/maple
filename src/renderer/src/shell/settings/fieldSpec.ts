export type FieldSpec = {
  key: string;
  label: string;
  kind: 'text' | 'number' | 'boolean' | 'list' | 'file' | 'folder';
  placeholder?: string;
  hint?: string;
  restart?: boolean;
  multiline?: boolean;
};
