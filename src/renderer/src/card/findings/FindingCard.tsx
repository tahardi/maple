import type { Finding } from '@shared/types/findings/finding';
import type { LessonSummary } from '@shared/types/learning/lessonSummary';
import { effectiveSeverity } from '@shared/findings/effectiveSeverity';
import { Badge } from '@renderer/shell/blocks/Badge';
import { Button } from '@renderer/shell/blocks/Button';
import { AttackStory } from '@renderer/security/visual/AttackStory';
import { DecisionBox } from './DecisionBox';
import { LearnLink } from './LearnLink';
import { SEVERITY_TONES } from './severityTones';
import styles from './FindingCard.module.css';

type FindingCardProps = {
  tabId: string;
  finding: Finding;
  working: boolean;
  lessons: readonly LessonSummary[];
  onCollapse: () => void;
};

export function FindingCard({ tabId, finding, working, lessons, onCollapse }: FindingCardProps) {
  const severity = effectiveSeverity(finding);
  const steps = finding.visual?.path;
  const section = (label: string, text: string) => (
    <section className={styles.section}>
      <h4 className={styles.label}>{label}</h4>
      <p className={styles.text}>{text}</p>
    </section>
  );
  return (
    <article className={styles.finding}>
      <div className={styles.part}>
        <div className={styles.top}>
          <Badge tone={SEVERITY_TONES[severity]}>{severity}</Badge>
          <Button label="Collapse" onClick={onCollapse} />
        </div>
        <h3 className={styles.title}>{finding.headline ?? finding.title}</h3>
      </div>
      <div className={styles.part}>
        {section("What's wrong", finding.what)}
        {section('What could happen', finding.impact)}
        {section('What makes it possible', finding.how)}
        {section('How to fix it', finding.defense)}
        {steps && (
          <details className={styles.story}>
            <summary className={styles.summary}>Walkthrough an example</summary>
            <AttackStory steps={steps} fixStopsAfter={finding.visual?.fixStopsAfter} />
          </details>
        )}
      </div>
      <div className={styles.part} data-kind="decide" data-part="decide">
        <DecisionBox tabId={tabId} finding={finding} working={working} />
      </div>
      <LearnLink tabId={tabId} finding={finding} working={working} lessons={lessons} />
    </article>
  );
}
