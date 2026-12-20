import type { ReactNode } from 'react';
import type { TabStatus } from '@shared/types/tabs/tabStatus';
import { useEffect, useMemo, useRef } from 'react';
import { useMaple } from '../store';
import { Notice } from '@renderer/shell/blocks/Notice';
import { ActionBar } from './ActionBar';
import { DictateButton } from './dictation/DictateButton';
import { useDictation } from './dictation/useDictation';
import { useDictationKeys } from './dictation/useDictationKeys';
import { useDictationSettings } from './dictation/useDictationSettings';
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
  bar?: ReactNode;
  dictateInto?: ((text: string) => void) | null;
  focusRequest?: number;
};

export function ClaudePane({ tabId, actions, approve, bar, dictateInto = null, focusRequest = 0 }: ClaudePaneProps) {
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
  const settings = useDictationSettings();
  const dictation = useDictation(tabId, dictateInto);
  useDictationKeys(host, dictation, settings?.transcriber != null);

  return (
    <div className={styles.pane} data-dictation={dictation.phase}>
      <ActionBar actions={actions}>
        {bar}
        {approve}
        {settings !== null && <DictateButton dictation={dictation} settings={settings} />}
        <ScrollSpeed value={wheelLines} onChange={setWheelLines} onClose={focusTerminal} />
      </ActionBar>
      {dictation.notice !== null && (
        <Notice tone={dictation.notice.tone} onDismiss={dictation.dismiss}>
          {dictation.notice.text}
        </Notice>
      )}
      <div className={styles.body}>
        <div ref={host} className={styles.terminal} />
        {status?.sessionAlive === false && (
          <SessionEnded tabId={tabId} exitCode={status.exitCode} resumeFailed={status.resumeFailed} />
        )}
      </div>
    </div>
  );
}
