import { useMaple } from '@renderer/store';
import { Button } from '@renderer/shell/blocks/Button';
import styles from './VibeStatusBar.module.css';

const BLOCKED = {
  ready: null,
  starting: null,
  merging: 'A merge is already running.',
  restarting: 'Maple is restarting.',
};

export function VibeStatusBar() {
  const info = useMaple((s) => s.channel);
  const requestMergeMain = useMaple((s) => s.requestMergeMain);
  const mergeStatus = useMaple((s) => s.mergeMainStatus);
  if (info?.channel !== 'vibe') {
    return null;
  }
  return (
    <div className={styles.bar}>
      <span role="status">
        {info.host ? 'Vibemode: unreviewed code with your full access.' : 'Vibemode: unreviewed code, inside the VM.'}
      </span>
      <span className={styles.merge}>
        <Button
          label="Merge main into Vibemode"
          busy={mergeStatus === 'starting'}
          busyLabel="Starting merge…"
          disabled={BLOCKED[mergeStatus] !== null}
          reason={BLOCKED[mergeStatus]}
          onClick={requestMergeMain}
        />
      </span>
    </div>
  );
}
