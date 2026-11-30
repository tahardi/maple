import { useState } from 'react';
import type { Finding } from '@shared/types/findings/finding';
import type { FindingsFile } from '@shared/types/findings/findingsFile';
import type { Severity } from '@shared/types/findings/severity';
import { awaitingHandover } from '@shared/findings/awaitingHandover';
import { Badge } from '@renderer/shell/blocks/Badge';
import { Notice } from '@renderer/shell/blocks/Notice';
import { useMaple } from '@renderer/store';
import { useLessons } from '@renderer/learning/useLessons';
import { ApplyDecisionsButton } from './ApplyDecisionsButton';
import { FindingCard } from './FindingCard';
import { FindingRow } from './FindingRow';
import styles from './FindingsView.module.css';

const ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2 };

function addressed(finding: Finding): boolean {
  return finding.applied !== null && finding.decision !== null;
}

function openKey(finding: Finding): string {
  return `${finding.id}:${finding.applied?.at ?? ''}`;
}

type FindingsViewProps = { tabId: string; file: FindingsFile | null; error: string | null };

export function FindingsView({ tabId, file, error }: FindingsViewProps) {
  const working = useMaple((s) => tabId in s.statuses && s.statuses[tabId].dot === 'working');
  const fromVm = useMaple((s) => (s.config?.data?.remote ?? null) !== null);
  const { lessons } = useLessons();
  const [toggled, setToggled] = useState<Record<string, boolean>>({});
  const findings = [...(file?.findings ?? [])].sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
  const isOpen = (finding: Finding): boolean => toggled[openKey(finding)] ?? !addressed(finding);
  const setOpen = (finding: Finding, open: boolean): void => {
    setToggled((current) => ({ ...current, [openKey(finding)]: open }));
  };
  if (error !== null) {
    return (
      <div className={styles.view}>
        <Notice tone="danger">{error}</Notice>
      </div>
    );
  }
  return (
    <div className={styles.view}>
      {fromVm && (
        <div className={styles.source}>
          <Badge>From the VM</Badge>
        </div>
      )}
      {findings.some(awaitingHandover) && <ApplyDecisionsButton tabId={tabId} />}
      {findings.length === 0 ? (
        <p className={styles.empty}>No findings</p>
      ) : (
        <ol className={styles.list} aria-label="Findings">
          {findings.map((finding) => (
            <li key={finding.id}>
              {isOpen(finding) ? (
                <FindingCard
                  tabId={tabId}
                  finding={finding}
                  working={working}
                  lessons={lessons}
                  onCollapse={() => {
                    setOpen(finding, false);
                  }}
                />
              ) : (
                <FindingRow
                  finding={finding}
                  onOpen={() => {
                    setOpen(finding, true);
                  }}
                />
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
