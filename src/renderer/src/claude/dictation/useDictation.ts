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

type Recording = { recorder: MediaRecorder | null; box?: number | null };

function release(stream: MediaStream | null): void {
  stream?.getTracks().forEach((track) => {
    track.stop();
  });
}

export function useDictation(tabId: string, into: ((text: string) => void) | null = null): Dictation {
  const [phase, setPhase] = useState<DictationPhase>('idle');
  const [notice, setNotice] = useState<DictationNotice | null>(null);
  const phaseRef = useRef<DictationPhase>('idle');
  const current = useRef<Recording | null>(null);
  const intoRef = useRef(into);
  const closedBoxes = useRef(0);

  const go = useCallback((next: DictationPhase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  const openBox = useCallback(() => (intoRef.current === null ? null : closedBoxes.current), []);

  const transcribe = useCallback(
    async (blob: Blob, box: number | null) => {
      go('transcribing');
      const api = window.maple.dictation;
      try {
        const audio = new Uint8Array(await blob.arrayBuffer());
        const send = () => (box === null ? api.dictate(tabId, audio) : api.transcribe(audio));
        const text = audio.byteLength === 0 ? '' : await send();
        if (text === '') {
          setNotice({ tone: 'info', text: 'Heard no speech' });
        } else if (box !== null && box === openBox()) {
          intoRef.current?.(text);
        }
      } catch (err) {
        setNotice({ tone: 'danger', text: errorText(err) });
      } finally {
        go('idle');
      }
    },
    [tabId, go, openBox],
  );

  const start = useCallback(async () => {
    const recording: Recording = { recorder: null };
    current.current = recording;
    go('starting');
    setNotice(null);
    let stream: MediaStream | null = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (current.current !== recording) {
        release(stream);
        return;
      }
      const recorder = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      recorder.ondataavailable = (e) => {
        chunks.push(e.data);
      };
      recorder.onstop = () => {
        release(recorder.stream);
        if (current.current === recording) {
          current.current = null;
          const box = recording.box === undefined ? openBox() : recording.box;
          void transcribe(new Blob(chunks, { type: recorder.mimeType }), box);
        }
      };
      recorder.start();
      recording.recorder = recorder;
      go('listening');
    } catch (err) {
      release(stream);
      if (current.current === recording) {
        current.current = null;
        go('idle');
        setNotice({ tone: 'danger', text: `opening the microphone: ${errorText(err)}` });
      }
    }
  }, [go, transcribe, openBox]);

  const discard = useCallback(() => {
    const recorder = current.current?.recorder;
    current.current = null;
    recorder?.stop();
  }, []);

  const cancel = useCallback(() => {
    if (phaseRef.current === 'starting' || phaseRef.current === 'listening') {
      discard();
      go('idle');
    }
  }, [discard, go]);

  const toggle = useCallback(() => {
    if (phaseRef.current === 'idle') {
      void start();
    } else if (phaseRef.current === 'listening') {
      go('transcribing');
      if (current.current !== null) {
        current.current.box = openBox();
        current.current.recorder?.stop();
      }
    }
  }, [start, go, openBox]);

  const dismiss = useCallback(() => {
    setNotice(null);
  }, []);

  useEffect(() => {
    const closed = intoRef.current !== null && into === null;
    intoRef.current = into;
    if (closed) {
      closedBoxes.current += 1;
      cancel();
    }
  }, [into, cancel]);

  useEffect(() => discard, [discard]);

  return { phase, notice, toggle, cancel, dismiss };
}
