export type FieldSpec = {
  key: string;
  label: string;
  kind: 'text' | 'number' | 'boolean' | 'list' | 'file' | 'folder';
  placeholder?: string;
  hint?: string;
  step?: number;
  required?: boolean;
  restart?: boolean;
  multiline?: boolean;
};
