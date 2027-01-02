import { type ReactNode, useContext, useEffect, useRef, useState } from 'react';
import { Button } from '../blocks/Button';
import styles from './CopyBlock.module.css';
import { RunCommand } from './runCommand';

type CopyState = 'idle' | 'copied' | 'failed';

const LABELS: Record<CopyState, string> = { idle: 'Copy', copied: 'Copied', failed: 'Copy failed' };

export function CopyBlock({ text, children }: { text: string; children?: ReactNode }) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [state, setState] = useState<CopyState>('idle');
  const run = useContext(RunCommand);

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
    navigator.clipboard.writeText(text).then(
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
      <pre>{children}</pre>
      <div className={styles.buttons}>
        <Button label={LABELS[state]} ariaLabel="Copy code" onClick={copy} />
        {run !== null && (
          <Button
            label="Run"
            ariaLabel="Run in terminal"
            onClick={() => {
              run(text);
            }}
          />
        )}
      </div>
    </div>
  );
}
