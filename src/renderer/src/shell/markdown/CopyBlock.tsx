import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Button } from '../blocks/Button';
import styles from './CopyBlock.module.css';

type CopyState = 'idle' | 'copied' | 'failed';

const LABELS: Record<CopyState, string> = { idle: 'Copy', copied: 'Copied', failed: 'Copy failed' };

export function CopyBlock({ children }: { children?: ReactNode }) {
  const ref = useRef<HTMLPreElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [state, setState] = useState<CopyState>('idle');

  useEffect(
    () => () => {
      if (timer.current !== null) {
        clearTimeout(timer.current);
      }
    },
    [],
  );

  function show(next: CopyState) {
    setState(next);
    if (timer.current !== null) {
      clearTimeout(timer.current);
    }
    timer.current = setTimeout(() => {
      setState('idle');
    }, 1500);
  }

  function copy() {
    navigator.clipboard.writeText(ref.current?.textContent ?? '').then(
      () => {
        show('copied');
      },
      () => {
        show('failed');
      },
    );
  }

  return (
    <div className={styles.block}>
      <pre ref={ref}>{children}</pre>
      <Button label={LABELS[state]} ariaLabel="Copy code" onClick={copy} />
    </div>
  );
}
