import { useCallback, useEffect, useRef, useState } from 'react';
import { errorText } from '@shared/errors/errorText';
import type { Tone } from '@renderer/shell/blocks/tone';

export type DictationPhase = 'idle' | 'starting' | 'listening' | 'transcribing';

export type DictationNotice = { tone: Tone; text: string };

export type Dictation = {
  phase: DictationPhase;
  notice: DictationNotice | null;
  toggle: () => void;
  cancel: () => void;
  dismiss: () => void;
};

const NO_SPEECH: DictationNotice = { tone: 'info', text: 'Heard no speech' };

export function useDictation(tabId: string, into: ((text: string) => void) | null = null): Dictation {
  const [phase, setPhase] = useState<DictationPhase>('idle');
  const [notice, setNotice] = useState<DictationNotice | null>(null);
  const phaseRef = useRef<DictationPhase>('idle');
  const recorder = useRef<MediaRecorder | null>(null);
  const discard = useRef(false);
  const sink = useRef(into);

  useEffect(() => {
    sink.current = into;
  }, [into]);

  const go = useCallback((next: DictationPhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const transcribe = useCallback(
    async (blob: Blob) => {
      const audio = new Uint8Array(await blob.arrayBuffer());
      try {
        const target = sink.current;
        const { dictation } = window.maple;
        const text =
          audio.byteLength === 0
            ? ''
            : await (target === null ? dictation.dictate(tabId, audio) : dictation.transcribe(audio));
        if (text === '') {
          setNotice(NO_SPEECH);
        } else if (target !== null) {
          target(text);
        }
      } catch (err) {
        setNotice({ tone: 'danger', text: errorText(err) });
      } finally {
        go('idle');
      }
    },
    [tabId, go],
  );

  const start = useCallback(async () => {
    go('starting');
    setNotice(null);
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      go('idle');
      setNotice({ tone: 'danger', text: `opening the microphone: ${errorText(err)}` });
      return;
    }
    const release = () => {
      stream.getTracks().forEach((track) => {
        track.stop();
      });
    };
    if (phaseRef.current !== 'starting') {
      release();
      return;
    }
    const rec = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => {
      chunks.push(e.data);
    };
    rec.onstop = () => {
      release();
      recorder.current = null;
      if (discard.current) {
        discard.current = false;
        return;
      }
      void transcribe(new Blob(chunks, { type: rec.mimeType }));
    };
    recorder.current = rec;
    rec.start();
    go('listening');
  }, [go, transcribe]);

  const cancel = useCallback(() => {
    if (phaseRef.current === 'starting') {
      go('idle');
      return;
    }
    if (phaseRef.current !== 'listening') {
      return;
    }
    discard.current = true;
    go('idle');
    recorder.current?.stop();
  }, [go]);

  const toggle = useCallback(() => {
    if (phaseRef.current === 'idle') {
      void start();
    } else if (phaseRef.current === 'listening') {
      go('transcribing');
      recorder.current?.stop();
    }
  }, [start, go]);

  const dismiss = useCallback(() => {
    setNotice(null);
  }, []);

  useEffect(
    () => () => {
      discard.current = true;
      recorder.current?.stop();
    },
    [],
  );

  return { phase, notice, toggle, cancel, dismiss };
}
