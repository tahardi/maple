import type { ReactNode } from 'react';
import type { TabStatus } from '@shared/types/tabs/tabStatus';
import { useEffect, useMemo, useRef } from 'react';
import { useMaple } from '../store';
import { ActionBar } from './ActionBar';
import styles from './ClaudePane.module.css';
import { ScrollSpeed } from './ScrollSpeed';
import { SessionEnded } from './SessionEnded';
import { useXterm, type XtermIo } from './useXterm';
import { useWheelLines } from './useWheelLines';

export type PaneAction = {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  reason?: string;
};

type ClaudePaneProps = {
  tabId: string;
  actions: readonly PaneAction[];
  approve?: ReactNode;
  focusRequest?: number;
};

export function ClaudePane({ tabId, actions, approve, focusRequest = 0 }: ClaudePaneProps) {
  const host = useRef<HTMLDivElement>(null);
  const status = useMaple((s): TabStatus | undefined => s.statuses[tabId]);
  const [wheelLines, setWheelLines] = useWheelLines();
  const wheelLinesRef = useRef(wheelLines);

  useEffect(() => {
    wheelLinesRef.current = wheelLines;
  }, [wheelLines]);

  const io = useMemo((): XtermIo => {
    const { session } = window.maple;
    return {
      write: (data) => {
        session.write(tabId, data);
      },
      resize: (cols, rows) => {
        session.resize(tabId, cols, rows);
      },
      backlog: () => session.backlog(tabId),
      onData: (cb) => session.onData(tabId, cb),
      wheelLines: () => wheelLinesRef.current,
    };
  }, [tabId]);
  const focusTerminal = useXterm(host, io);
  useEffect(() => {
    if (focusRequest > 0) {
      focusTerminal();
    }
  }, [focusRequest, focusTerminal]);

  return (
    <div className={styles.pane}>
      <ActionBar actions={actions}>
        {approve}
        <ScrollSpeed value={wheelLines} onChange={setWheelLines} onClose={focusTerminal} />
      </ActionBar>
      <div className={styles.body}>
        <div ref={host} className={styles.terminal} />
        {status?.sessionAlive === false && (
          <SessionEnded tabId={tabId} exitCode={status.exitCode} resumeFailed={status.resumeFailed} />
        )}
      </div>
    </div>
  );
}
