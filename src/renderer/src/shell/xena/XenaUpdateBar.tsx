import { useCallback, useEffect, useState } from 'react';
import { Notice } from '@renderer/shell/blocks/Notice';
import type { XenaActionResult } from '@shared/types/xena/xenaActionResult';
import type { XenaCheck } from '@shared/types/xena/xenaCheck';
import type { XenaRelease } from '@shared/types/xena/xenaRelease';
import { XenaActionButton } from './XenaActionButton';
import { RestartSessionsButton } from './RestartSessionsButton';

export const XENA_CHECK_MS = 15 * 60_000;

export function XenaUpdateBar() {
  const [check, setCheck] = useState<XenaCheck | null>(null);
  const [release, setRelease] = useState<XenaRelease | null>(null);
  const [result, setResult] = useState<XenaActionResult | null>(null);
  const [dismissed, setDismissed] = useState<readonly string[]>([]);

  const refresh = useCallback(() => {
    void window.maple.xena.check().then((c) => {
      setCheck(c.check);
    });
    void window.maple.xena.release().then(setRelease);
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, XENA_CHECK_MS);
    return () => {
      clearInterval(timer);
    };
  }, [refresh]);

  const dismiss = (key: string) => () => {
    setDismissed((d) => [...d, key]);
  };
  const shown = (key: string) => !dismissed.includes(key);
  const stale = check !== null && !check.upToDate ? check : null;
  const newer = release?.updateAvailable === true ? release : null;

  return (
    <>
      {stale !== null && !stale.needsRebuild && shown(stale.summary) && (
        <Notice tone="info" onDismiss={dismiss(stale.summary)}>
          Xena VM is out of date: {stale.changes.map((c) => c.part).join(', ')}.{' '}
          <XenaActionButton
            action="update"
            label="Update VM"
            variant="primary"
            busyLabel="Updating the VM; approve the password prompt…"
            onDone={(r) => {
              setResult(r);
              refresh();
            }}
          />
        </Notice>
      )}
      {stale?.needsRebuild === true && shown(stale.summary) && (
        <Notice tone="warning" onDismiss={dismiss(stale.summary)}>
          Xena VM needs a rebuild: {stale.summary}. Run <code>make vm-rebuild</code> in the Xena checkout. It replaces
          the VM and its disk.
        </Notice>
      )}
      {newer !== null && shown(newer.latest) && (
        <Notice tone="info" onDismiss={dismiss(newer.latest)}>
          Xena {newer.latest} is out; this computer has {newer.installed}. Install it with <code>make install</code> in
          the Xena checkout.
        </Notice>
      )}
      {result !== null &&
        (result.error !== null ? (
          <Notice
            tone="danger"
            onDismiss={() => {
              setResult(null);
            }}
          >
            {result.error}
          </Notice>
        ) : (
          <Notice
            tone="info"
            onDismiss={() => {
              setResult(null);
            }}
          >
            Xena VM updated. Claude sessions already open keep the old Claude Code until you restart them.{' '}
            <RestartSessionsButton />
          </Notice>
        ))}
    </>
  );
}
