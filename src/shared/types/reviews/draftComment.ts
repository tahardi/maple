import type { Severity } from '../findings/severity';

export type DraftComment = {
  id: string;
  path: string;
  line: number;
  body: string;
  kind: 'review' | 'security';
  severity: Severity | null;
};
