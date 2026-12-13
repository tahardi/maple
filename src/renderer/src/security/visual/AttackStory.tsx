import type { ReactNode } from 'react';
import type { AttackStep } from '@shared/types/findings/findingVisual';
import styles from './AttackStory.module.css';

type AttackStoryProps = { steps: readonly AttackStep[]; fixStopsAfter?: number };

export function AttackStory({ steps, fixStopsAfter }: AttackStoryProps) {
  const items: ReactNode[] = [];
  steps.forEach((step, index) => {
    const number = index + 1;
    if (step.zone && step.zone !== steps[index - 1]?.zone) {
      items.push(
        <li key={`zone-${String(number)}`} className={styles.place}>
          {step.zone}
        </li>,
      );
    }
    const stopped = fixStopsAfter !== undefined && number > fixStopsAfter;
    items.push(
      <li key={`step-${String(number)}`} className={styles.step} data-stopped={stopped || undefined}>
        <span className={styles.number}>{number}</span>
        <span>{step.step}</span>
      </li>,
    );
    if (number === fixStopsAfter) {
      items.push(
        <li key="stop" className={styles.stop}>
          The fix stops it here.
        </li>,
      );
    }
  });
  return <ol className={styles.story}>{items}</ol>;
}
