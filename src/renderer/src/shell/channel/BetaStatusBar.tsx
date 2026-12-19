import { useMaple } from '@renderer/store';
import styles from './BetaStatusBar.module.css';

export function BetaStatusBar() {
  const info = useMaple((s) => s.channel);
  if (info?.channel !== 'beta') {
    return null;
  }
  return (
    <div role="status" className={styles.bar}>
      Running in Vibe mode {info.sha}, built {new Date(info.built).toLocaleString()}. Unreviewed code runs on this
      desktop with your full access.
    </div>
  );
}
