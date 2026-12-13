import { useCallback, useRef, useState } from 'react';
import type { Finding } from '@shared/types/findings/finding';
import type { FindingDecision } from '@shared/types/findings/findingDecision';
import type { DecisionInput } from '@shared/types/findings/decisionInput';
import type { Severity } from '@shared/types/findings/severity';
import { errorText } from '@shared/errors/errorText';
import { Button } from '@renderer/shell/blocks/Button';
import { Notice } from '@renderer/shell/blocks/Notice';
import { useDismiss } from '@renderer/shell/menu/useDismiss';
import { useMenuKeys } from '@renderer/shell/menu/useMenuKeys';
import { AcceptRiskDialog } from './AcceptRiskDialog';
import { DECISION_LABELS } from './decisionLabels';
import styles from './FindingCard.module.css';

type Kind = FindingDecision['kind'];

const CHOICES: readonly { kind: Kind; note: string }[] = [
  { kind: 'fix-now', note: 'Claude fixes it in this pull request.' },
  { kind: 'fix-later', note: 'Files a card to fix it later.' },
  { kind: 'accept-risk', note: 'Asks why, then keeps your reason.' },
  { kind: 'not-real', note: 'Claude got it wrong; drop it.' },
];

const SEVERITIES: readonly { value: Severity; label: string }[] = [
  { value: 'high', label: 'High' },
  { value: 'medium', label: 'Medium' },
  { value: 'low', label: 'Low' },
];

type DecisionBoxProps = {
  tabId: string;
  finding: Finding;
  working: boolean;
};

function lockReason(finding: Finding, working: boolean): string | null {
  if (finding.applied !== null) {
    return 'Applied';
  }
  return working ? 'Claude is working' : null;
}

export function DecisionBox({ tabId, finding, working }: DecisionBoxProps) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accepting, setAccepting] = useState(false);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const close = useCallback(() => {
    setOpen(false);
  }, []);
  useDismiss(root, open, close);
  const onMenuKeyDown = useMenuKeys(menu, open);
  const locked = lockReason(finding, working);
  const recommend = finding.recommend ?? null;
  const decision = finding.decision;
  const chosen = decision?.kind ?? recommend?.decision ?? null;
  const fingerprint = finding.fingerprint ?? '';

  const run = async (call: () => Promise<void>): Promise<boolean> => {
    setOpen(false);
    setPending(true);
    setError(null);
    try {
      await call();
      return true;
    } catch (err) {
      setError(errorText(err));
      return false;
    } finally {
      setPending(false);
    }
  };

  const decide = (input: DecisionInput) =>
    run(() => window.maple.findings.decide(tabId, finding.id, fingerprint, input));

  const choose = (kind: Kind) => {
    setOpen(false);
    if (kind === decision?.kind) {
      return;
    }
    if (kind === 'accept-risk') {
      setError(null);
      setAccepting(true);
    } else {
      void decide({ kind, reason: null });
    }
  };

  const override = (severity: Severity) => {
    const next = finding.severityOverride === severity ? null : severity;
    void run(() => window.maple.findings.override(tabId, finding.id, fingerprint, next));
  };

  return (
    <div className={styles.decisions}>
      {recommend !== null && (
        <p className={styles.suggestion}>
          <strong>{`Claude suggests: ${DECISION_LABELS[recommend.decision].toLowerCase()}.`}</strong>{' '}
          <span>{recommend.why}</span>
        </p>
      )}
      <div ref={root} className={styles.menuAnchor}>
        <Button
          label={`${chosen === null ? 'Choose' : DECISION_LABELS[chosen]} ▾`}
          variant="primary"
          disabled={locked !== null}
          busy={pending}
          busyLabel="Saving…"
          haspopup="menu"
          expanded={open}
          onClick={() => {
            setOpen(!open);
          }}
        />
        {open && (
          <div ref={menu} role="menu" className={styles.menu} onKeyDown={onMenuKeyDown}>
            {CHOICES.map(({ kind, note }) => (
              <button
                key={kind}
                type="button"
                role="menuitemradio"
                aria-checked={chosen === kind}
                onClick={() => {
                  choose(kind);
                }}
              >
                <span>{DECISION_LABELS[kind]}</span>
                <span className={styles.menuNote}>{note}</span>
              </button>
            ))}
            <hr className={styles.divider} />
            <div className={styles.severityRow}>
              <span className={styles.menuNote}>Severity</span>
              {SEVERITIES.map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  role="menuitemradio"
                  aria-checked={finding.severityOverride === value}
                  onClick={() => {
                    override(value);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
      {decision?.reason != null && <p className={styles.reason}>{`Reason: ${decision.reason}`}</p>}
      {locked !== null && <span className={styles.locked}>{locked}</span>}
      {error !== null && !accepting && <Notice tone="danger">{error}</Notice>}
      {accepting && (
        <AcceptRiskDialog
          initialReason={decision?.reason ?? (recommend?.decision === 'accept-risk' ? recommend.why : '')}
          busy={pending}
          error={error}
          onConfirm={(reason) => {
            void decide({ kind: 'accept-risk', reason }).then((saved) => {
              if (saved) {
                setAccepting(false);
              }
            });
          }}
          onClose={() => {
            setAccepting(false);
          }}
        />
      )}
    </div>
  );
}
