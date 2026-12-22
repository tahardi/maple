import { useEffect, useState } from 'react';
import { errorText } from '@shared/errors/errorText';
import type { XenaAction } from '@shared/types/xena/xenaAction';
import type { XenaChecked } from '@shared/types/xena/xenaChecked';
import type { XenaRelease } from '@shared/types/xena/xenaRelease';
import { useMaple } from '../../../store';
import { Notice } from '../../blocks/Notice';
import { XenaActionButton } from '../../xena/XenaActionButton';
import { RestartSessionsButton } from '../../xena/RestartSessionsButton';
import styles from '../SettingsDialog.module.css';

function checkText(checked: XenaChecked | null): string {
  if (checked === null) {
    return 'Checking the VM…';
  }
  if (checked.check === null) {
    return checked.error ?? '';
  }
  return checked.check.upToDate ? "The VM matches what this computer's Xena would build." : checked.check.summary;
}

function releaseText(release: XenaRelease | null): string {
  if (release === null) {
    return '…';
  }
  const newest = release.latest === '' ? release.error : `newest release ${release.latest}`;
  return `${release.installed === '' ? 'unknown' : release.installed}${newest === null ? '' : ` (${newest})`}`;
}

const DONE: Record<XenaAction, string> = { update: 'VM updated.', start: 'VM started.', stop: 'VM stopped.' };

const CONFIRM_STOP = {
  title: 'Stop the Xena VM?',
  body: 'Every Claude session and terminal running in the VM stops with it.',
  label: 'Stop the VM',
};

function clearResult() {
  useMaple.setState({ xenaResult: null });
}

export function XenaVmControls() {
  const result = useMaple((s) => s.xenaResult);
  const vm = useMaple((s) => s.xenaStatus?.vmVersions);
  const idle = useMaple((s) => s.xenaRunning === null);
  const [checked, setChecked] = useState<XenaChecked | null>(null);
  const [release, setRelease] = useState<XenaRelease | null>(null);

  useEffect(() => {
    if (!idle) {
      return;
    }
    let live = true;
    void window.maple.xena
      .check()
      .catch((err: unknown) => ({ check: null, error: errorText(err) }))
      .then((next) => {
        if (live) {
          setChecked(next);
        }
      });
    return () => {
      live = false;
    };
  }, [idle]);

  useEffect(() => {
    void window.maple.xena
      .release()
      .catch((err: unknown) => ({ installed: '', latest: '', updateAvailable: false, error: errorText(err) }))
      .then(setRelease);
  }, []);

  return (
    <>
      <ul className={styles.facts}>
        <li>Xena on this computer: {releaseText(release)}</li>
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
        />
        <XenaActionButton action="start" label="Start" busyLabel="Starting; touch your YubiKey…" />
        <XenaActionButton action="stop" label="Stop…" busyLabel="Stopping…" confirm={CONFIRM_STOP} />
        <RestartSessionsButton />
      </div>
      {result !== null && result.error !== null && (
        <Notice tone="danger" onDismiss={clearResult}>
          {result.error}
        </Notice>
      )}
      {result !== null && result.error === null && (
        <Notice tone="info" onDismiss={clearResult}>
          {DONE[result.action]}
        </Notice>
      )}
      {result !== null && result.output.length > 0 && <pre className={styles.output}>{result.output.join('\n')}</pre>}
      <p className={styles.note}>
        Update VM also sends Maple&apos;s settings to the VM. A rebuild replaces the VM and its disk, so run{' '}
        <code>make vm-rebuild</code> yourself in the Xena checkout. The VM&apos;s size, network and allowlists change
        only through a reviewed Xena pull request.
      </p>
    </>
  );
}
