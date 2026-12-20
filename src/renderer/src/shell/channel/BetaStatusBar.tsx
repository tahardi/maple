import { useMaple } from '@renderer/store';
import styles from './BetaStatusBar.module.css';

export function BetaStatusBar() {
  const info = useMaple((s) => s.channel);
  if (info?.channel !== 'beta') {
    return null;
  }
  return (
    <div role="status" className={styles.bar}>
      {info.host ? 'Vibe mode: unreviewed code with your full access.' : 'Vibe mode: unreviewed code, inside the VM.'}
    </div>
  );
}
