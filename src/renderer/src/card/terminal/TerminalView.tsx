import { useEffect, useMemo, useRef, useState } from 'react';
import { SSH_LOST_CODE } from '@shared/sessions/sshLostCode';
import { useXterm, type XtermIo } from '@renderer/claude/useXterm';
import { Button } from '@renderer/shell/blocks/Button';
import { Notice } from '@renderer/shell/blocks/Notice';
import { errorText } from '@shared/errors/errorText';
import styles from './TerminalView.module.css';

type Props = { tabId: string; terminalId: string; hidden?: boolean };

export function TerminalView({ tabId, terminalId, hidden }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [exitCode, setExitCode] = useState<number | null>(null);
  const [restarting, setRestarting] = useState(false);
  const [restartError, setRestartError] = useState<string | null>(null);
  const exits = useRef(0);

  useEffect(() => {
    const { terminal } = window.maple;
    void terminal.open(tabId, terminalId);
    return terminal.onExit(terminalId, (code) => {
      exits.current += 1;
      setExitCode(code);
    });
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
    const seen = exits.current;
    setRestarting(true);
    setRestartError(null);
    window.maple.terminal.open(tabId, terminalId).then(
      () => {
        setRestarting(false);
        if (exits.current === seen) {
          setExitCode(null);
        }
      },
      (err: unknown) => {
        setRestarting(false);
        setRestartError(errorText(err));
      },
    );
  };

  return (
    <div className={styles.view} hidden={hidden}>
      <div ref={host} className={styles.terminal} />
      {exitCode !== null && (
        <div className={styles.overlay}>
          <p>{exitCode === SSH_LOST_CODE ? 'Lost the VM link' : `Shell exited (code ${String(exitCode)})`}</p>
          {restartError !== null && <Notice tone="danger">{restartError}</Notice>}
          <Button label="Restart" busy={restarting} busyLabel="Restarting…" onClick={restart} />
        </div>
      )}
    </div>
  );
}
