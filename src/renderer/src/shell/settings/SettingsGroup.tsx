import { useContext, type ReactNode } from 'react';
import { Badge } from '../blocks/Badge';
import { ActiveSection } from './activeSection';
import styles from './SettingsDialog.module.css';

type SettingsGroupProps = { title: string; about: ReactNode; badge?: string; children?: ReactNode };

export function SettingsGroup({ title, about, badge, children }: SettingsGroupProps) {
  const active = useContext(ActiveSection);
  if (active !== null && active !== title) {
    return null;
  }
  return (
    <section className={styles.group}>
      <h3>
        {title} {badge !== undefined && <Badge tone="warning">{badge}</Badge>}
      </h3>
      <p className={styles.note}>{about}</p>
      {children}
    </section>
  );
}
