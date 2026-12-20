import { useEffect, useMemo, useRef, useState } from 'react';
import { SSH_LOST_CODE } from '@shared/sessions/sshLostCode';
import { useXterm, type XtermIo } from '@renderer/claude/useXterm';
import { Button } from '@renderer/shell/blocks/Button';
import styles from './TerminalView.module.css';

type Props = { tabId: string; terminalId: string; hidden?: boolean };

export function TerminalView({ tabId, terminalId, hidden }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [exitCode, setExitCode] = useState<number | null>(null);
  const [restarting, setRestarting] = useState(false);

  useEffect(() => {
    const { terminal } = window.maple;
    void terminal.open(tabId, terminalId);
    return terminal.onExit(terminalId, setExitCode);
  }, [tabId, terminalId]);

  const io = useMemo((): XtermIo => {
    const { terminal } = window.maple;
    return {
      write: (data) => {
        terminal.write(terminalId, data);
      },
      resize: (cols, rows) => {
        terminal.resize(terminalId, cols, rows);
      },
      backlog: () => terminal.backlog(terminalId),
      onData: (cb) => terminal.onData(terminalId, cb),
    };
  }, [terminalId]);
  useXterm(host, io);

  const restart = () => {
    setRestarting(true);
    void window.maple.terminal.open(tabId, terminalId).finally(() => {
      setRestarting(false);
      setExitCode(null);
    });
  };

  return (
    <div className={styles.view} hidden={hidden}>
      <div ref={host} className={styles.terminal} />
      {exitCode !== null && (
        <div className={styles.overlay}>
          <p>{exitCode === SSH_LOST_CODE ? 'Lost the VM link' : `Shell exited (code ${String(exitCode)})`}</p>
          <Button label="Restart" busy={restarting} busyLabel="Restarting…" onClick={restart} />
        </div>
      )}
    </div>
  );
}
