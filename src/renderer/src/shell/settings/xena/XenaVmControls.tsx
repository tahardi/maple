import { useEffect, useState } from 'react';
import { Notice } from '../../blocks/Notice';
import { XenaActionButton } from '../../xena/XenaActionButton';
import { RestartSessionsButton } from '../../xena/RestartSessionsButton';
import type { XenaStatus } from '@shared/types/app/xenaStatus';
import type { XenaActionResult } from '@shared/types/xena/xenaActionResult';
import type { XenaChecked } from '@shared/types/xena/xenaChecked';
import type { XenaRelease } from '@shared/types/xena/xenaRelease';
import styles from '../SettingsDialog.module.css';

function checkText(c: XenaChecked | null): string {
  if (c === null) {
    return 'Checking the VM…';
  }
  if (c.check === null) {
    return c.error ?? '';
  }
  return c.check.upToDate ? 'The VM matches what this computer’s Xena would build.' : c.check.summary;
}

export function XenaVmControls() {
  const [status, setStatus] = useState<XenaStatus | null>(null);
  const [checked, setChecked] = useState<XenaChecked | null>(null);
  const [release, setRelease] = useState<XenaRelease | null>(null);
  const [result, setResult] = useState<XenaActionResult | null>(null);

  const refresh = () => {
    void window.maple.app.xenaStatus().then(setStatus);
    void window.maple.xena.check().then(setChecked);
  };

  useEffect(() => {
    refresh();
    void window.maple.xena.release().then(setRelease);
  }, []);

  const done = (r: XenaActionResult) => {
    setResult(r);
    refresh();
  };
  const vm = status?.vmVersions;

  return (
    <>
      <ul className={styles.facts}>
        <li>
          Xena on this computer: {release === null ? '…' : release.installed}
          {release !== null && release.latest !== '' && ` (newest release ${release.latest})`}
        </li>
        <li>
          In the VM:{' '}
          {vm === undefined
            ? 'unknown until the next update'
            : `Xena ${vm.xena}, dotclaude ${vm.dotclaude.slice(0, 7)}, Claude Code ${vm.claudeCode}`}
        </li>
        <li>{checkText(checked)}</li>
      </ul>
      <div className={styles.actions}>
        <XenaActionButton
          action="update"
          label="Update VM"
          variant="primary"
          busyLabel="Updating; approve the password prompt…"
          onDone={done}
        />
        <XenaActionButton action="start" label="Start" busyLabel="Starting; touch your YubiKey…" onDone={done} />
        <XenaActionButton action="stop" label="Stop" busyLabel="Stopping…" onDone={done} />
        <XenaActionButton
          action="up"
          label="Send Maple settings to the VM"
          busyLabel="Sending; approve the password prompt…"
          onDone={done}
        />
        <RestartSessionsButton />
      </div>
      {result?.error != null && <Notice tone="danger">{result.error}</Notice>}
      {result !== null && result.output.length > 0 && <pre className={styles.output}>{result.output.join('\n')}</pre>}
      <p className={styles.note}>
        A rebuild replaces the VM and its disk, so run <code>make vm-rebuild</code> yourself in the Xena checkout. The
        VM’s size, network and allowlists change only through a reviewed Xena pull request.
      </p>
    </>
  );
}
