import type { ReactNode } from 'react';
import { Badge } from '../blocks/Badge';
import { sectionId } from './sectionId';
import styles from './SettingsDialog.module.css';

type SettingsGroupProps = { title: string; about: ReactNode; badge?: string; children?: ReactNode };

export function SettingsGroup({ title, about, badge, children }: SettingsGroupProps) {
  return (
    <section id={sectionId(title)} className={styles.group}>
      <h3>
        {title} {badge !== undefined && <Badge tone="warning">{badge}</Badge>}
      </h3>
      <p className={styles.note}>{about}</p>
      {children}
    </section>
  );
}
