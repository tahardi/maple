import { useMaple } from '@renderer/store';
import styles from './BetaStatusBar.module.css';

export function BetaStatusBar() {
  const info = useMaple((s) => s.channel);
  const requestMergeMain = useMaple((s) => s.requestMergeMain);
  if (info?.channel !== 'beta') {
    return null;
  }
  return (
    <div className={styles.bar}>
      <span role="status">
        {info.host ? 'Vibe mode: unreviewed code with your full access.' : 'Vibe mode: unreviewed code, inside the VM.'}
      </span>
      <button type="button" className={styles.merge} onClick={requestMergeMain}>
        Merge main into Vibemode
      </button>
    </div>
  );
}
