export type FieldSpec = {
  key: string;
  label: string;
  kind: 'text' | 'number' | 'boolean' | 'list' | 'file' | 'folder';
  placeholder?: string;
  hint?: string;
  required?: boolean;
  restart?: boolean;
  multiline?: boolean;
};
