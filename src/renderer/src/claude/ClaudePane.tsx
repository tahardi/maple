import type { ReactNode } from 'react';
import type { TabStatus } from '@shared/types/tabs/tabStatus';
import { useEffect, useMemo, useRef } from 'react';
import { Notice } from '@renderer/shell/blocks/Notice';
import { useMaple } from '../store';
import { ActionBar } from './ActionBar';
import styles from './ClaudePane.module.css';
import { DictateButton } from './dictation/DictateButton';
import { useCancelWhenHidden } from './dictation/useCancelWhenHidden';
import { useDictation } from './dictation/useDictation';
import { useDictationKeys } from './dictation/useDictationKeys';
import { useDictationSettings } from './dictation/useDictationSettings';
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
  focusRequest?: number;
  dictateInto?: ((text: string) => void) | null;
};

export function ClaudePane({ tabId, actions, approve, bar, focusRequest = 0, dictateInto = null }: ClaudePaneProps) {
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
  const ended = status?.sessionAlive === false;
  useDictationKeys(host, dictation, settings?.transcriber != null && (!ended || dictateInto !== null));
  useCancelWhenHidden(host, dictation.cancel);
  const thenFocus = (act: () => void) => () => {
    act();
    focusTerminal();
  };

  return (
    <div className={styles.pane} data-dictation={dictation.phase}>
      <ActionBar actions={actions}>
        {bar}
        {approve}
        <ScrollSpeed value={wheelLines} onChange={setWheelLines} onClose={focusTerminal} />
      </ActionBar>
      {dictation.notice !== null && (
        <Notice tone={dictation.notice.tone} onDismiss={dictation.dismiss}>
          {dictation.notice.text}
        </Notice>
      )}
      <div className={styles.body}>
        <div ref={host} className={styles.terminal} />
        {settings !== null && (
          <div
            className={styles.dictate}
            onMouseDown={(e) => {
              if (dictateInto !== null) {
                e.preventDefault();
              }
            }}
          >
            {dictateInto === null ? (
              <DictateButton
                dictation={{ ...dictation, toggle: thenFocus(dictation.toggle), cancel: thenFocus(dictation.cancel) }}
                settings={settings}
                ended={ended}
              />
            ) : (
              <DictateButton
                dictation={dictation}
                settings={{ ...settings, autoSend: false }}
                ended={false}
                cancelLabel="Cancel dictation"
              />
            )}
          </div>
        )}
        {ended && <SessionEnded tabId={tabId} exitCode={status.exitCode} resumeFailed={status.resumeFailed} />}
      </div>
    </div>
  );
}
