import { Button } from '@renderer/shell/blocks/Button';
import type { DictationSettings } from '@shared/types/dictation/dictationSettings';
import type { Dictation } from './useDictation';

type DictateButtonProps = {
  dictation: Dictation;
  settings: DictationSettings;
  ended: boolean;
  cancelLabel?: string;
};

export function DictateButton({ dictation, settings, ended, cancelLabel = 'Cancel' }: DictateButtonProps) {
  const { phase, toggle, cancel } = dictation;
  if (phase === 'idle' && settings.transcriber === null) {
    return <Button label="Dictate" disabled reason="Add a transcriber to config to dictate" />;
  }
  if (phase === 'idle' && ended) {
    return <Button label="Dictate" disabled reason="Resume the session to dictate" />;
  }
  if (phase === 'listening') {
    return (
      <>
        <Button
          label="Stop dictation"
          variant="danger"
          onClick={toggle}
          hint={`Listening. Double-tap Ctrl to ${settings.autoSend ? 'send' : 'finish'}, Esc to cancel`}
        />
        <Button label={cancelLabel} onClick={cancel} />
      </>
    );
  }
  return (
    <Button
      label="Dictate"
      onClick={toggle}
      busy={phase !== 'idle'}
      busyLabel={phase === 'starting' ? 'Opening the microphone…' : 'Transcribing…'}
      hint="or double-tap Ctrl"
    />
  );
}
