import { useCallback, useRef, useState } from 'react';
import type { Finding } from '@shared/types/findings/finding';
import type { FindingDecision } from '@shared/types/findings/findingDecision';
import type { DecisionInput } from '@shared/types/findings/decisionInput';
import type { Severity } from '@shared/types/findings/severity';
import { errorText } from '@shared/errors/errorText';
import { Badge } from '@renderer/shell/blocks/Badge';
import { Button } from '@renderer/shell/blocks/Button';
import { Notice } from '@renderer/shell/blocks/Notice';
import { useDismiss } from '@renderer/shell/menu/useDismiss';
import { useMenuKeys } from '@renderer/shell/menu/useMenuKeys';
import { AcceptRiskDialog } from './AcceptRiskDialog';
import { DECISION_LABELS } from './decisionLabels';
import styles from './FindingCard.module.css';

type Kind = FindingDecision['kind'];

type Trigger = 'agree' | 'menu' | 'change';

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
  const [pending, setPending] = useState<Trigger | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [accepting, setAccepting] = useState<Trigger | null>(null);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const close = useCallback(() => {
    setOpen(false);
  }, []);
  useDismiss(root, open, close);
  const onMenuKeyDown = useMenuKeys(menu, open);
  const locked = lockReason(finding, working);
  const blocked = locked !== null || pending !== null;
  const recommend = finding.recommend ?? null;
  const fingerprint = finding.fingerprint ?? '';

  const run = async (from: Trigger, call: () => Promise<void>): Promise<boolean> => {
    setOpen(false);
    setPending(from);
    setError(null);
    try {
      await call();
      return true;
    } catch (err) {
      setError(errorText(err));
      return false;
    } finally {
      setPending(null);
    }
  };

  const decide = (from: Trigger, decision: DecisionInput | null) =>
    run(from, () => window.maple.findings.decide(tabId, finding.id, fingerprint, decision));

  const choose = (from: Trigger, kind: Kind) => {
    if (kind === 'accept-risk') {
      setOpen(false);
      setError(null);
      setAccepting(from);
    } else {
      void decide(from, { kind, reason: null });
    }
  };

  const override = (severity: Severity) => {
    const next = finding.severityOverride === severity ? null : severity;
    void run('menu', () => window.maple.findings.override(tabId, finding.id, fingerprint, next));
  };

  const decision = finding.decision;
  const choices = CHOICES.filter((choice) => choice.kind !== recommend?.decision);

  return (
    <div className={styles.decisions}>
      {decision !== null ? (
        <>
          <div className={styles.buttons}>
            <span>Decided:</span>
            <Badge>{DECISION_LABELS[decision.kind]}</Badge>
            <Button
              label="Change"
              disabled={blocked}
              busy={pending === 'change'}
              busyLabel="Saving…"
              onClick={() => void decide('change', null)}
            />
          </div>
          {decision.reason != null && <p className={styles.reason}>{`Reason: ${decision.reason}`}</p>}
        </>
      ) : (
        <>
          {recommend !== null && (
            <p className={styles.text}>
              <strong>{`Claude suggests: ${DECISION_LABELS[recommend.decision].toLowerCase()}.`}</strong>{' '}
              <span>{recommend.why}</span>
            </p>
          )}
          <div className={styles.buttons}>
            {recommend !== null && (
              <Button
                label={`Agree: ${DECISION_LABELS[recommend.decision]}`}
                variant="primary"
                disabled={blocked}
                busy={pending === 'agree'}
                busyLabel="Saving…"
                onClick={() => {
                  choose('agree', recommend.decision);
                }}
              />
            )}
            <div ref={root} className={styles.menuAnchor}>
              <Button
                label={recommend !== null ? 'Decide differently ▾' : 'Decide ▾'}
                disabled={blocked}
                busy={pending === 'menu'}
                busyLabel="Saving…"
                haspopup="menu"
                expanded={open}
                onClick={() => {
                  setOpen(!open);
                }}
              />
              {open && (
                <div ref={menu} role="menu" className={styles.menu} onKeyDown={onMenuKeyDown}>
                  {choices.map(({ kind, note }) => (
                    <button
                      key={kind}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        choose('menu', kind);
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
          </div>
        </>
      )}
      {locked !== null && <span className={styles.locked}>{locked}</span>}
      {error !== null && accepting === null && <Notice tone="danger">{error}</Notice>}
      {accepting !== null && (
        <AcceptRiskDialog
          initialReason={recommend?.decision === 'accept-risk' ? recommend.why : ''}
          busy={pending !== null}
          error={error}
          onConfirm={(reason) => {
            void decide(accepting, { kind: 'accept-risk', reason }).then((saved) => {
              if (saved) {
                setAccepting(null);
              }
            });
          }}
          onClose={() => {
            setAccepting(null);
          }}
        />
      )}
    </div>
  );
}
