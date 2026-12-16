import type { Severity } from '@shared/types/findings/severity';
import type { DraftComment } from '@shared/types/reviews/draftComment';
import { SEVERITY_TONES } from '@renderer/card/findings/severityTones';
import { Badge } from '@renderer/shell/blocks/Badge';
import styles from './ReviewDraftNote.module.css';

const SEVERITY_LABELS: Record<Severity, string> = { high: 'High', medium: 'Medium', low: 'Low' };

export function ReviewDraftNote({ comment }: { comment: DraftComment }) {
  const { body, kind, severity } = comment;
  return (
    <div className={styles.note}>
      <div className={styles.label}>
        <Badge>Draft</Badge>
        {kind === 'security' && <Badge tone="danger">Security</Badge>}
        {severity !== null && <Badge tone={SEVERITY_TONES[severity]}>{SEVERITY_LABELS[severity]}</Badge>}
      </div>
      <div className={styles.body}>{body}</div>
    </div>
  );
}
