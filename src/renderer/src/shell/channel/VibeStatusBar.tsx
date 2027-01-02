import { useMaple } from '@renderer/store';
import styles from './VibeStatusBar.module.css';

export function VibeStatusBar() {
  const info = useMaple((s) => s.channel);
  if (info?.channel !== 'vibe') {
    return null;
  }
  return (
    <div className={styles.bar}>
      <span role="status">
        {info.host ? 'Vibemode: unreviewed code with your full access.' : 'Vibemode: unreviewed code, inside the VM.'}
      </span>
    </div>
  );
}
