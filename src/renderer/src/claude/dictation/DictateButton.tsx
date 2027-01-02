import { Button } from '@renderer/shell/blocks/Button';
import type { DictationSettings } from '@shared/types/dictation/dictationSettings';
import { MicIcon } from './MicIcon';
import type { Dictation } from './useDictation';

type DictateButtonProps = {
  dictation: Dictation;
  settings: DictationSettings;
  ended: boolean;
  cancelLabel?: string;
};

export function DictateButton({ dictation, settings, ended, cancelLabel = 'Cancel' }: DictateButtonProps) {
  const { phase, toggle, cancel } = dictation;
  const mic = <MicIcon />;
  if (phase === 'idle' && settings.transcriber === null) {
    return <Button label="Dictate" icon={mic} disabled reason="Add a transcriber to config to dictate" />;
  }
  if (phase === 'idle' && ended) {
    return <Button label="Dictate" icon={mic} disabled reason="Resume the session to dictate" />;
  }
  if (phase === 'listening') {
    return (
      <>
        <Button label={cancelLabel} variant="ghost" onClick={cancel} />
        <Button
          label="Stop dictation"
          icon={mic}
          variant="danger"
          onClick={toggle}
          hint={`Listening. Double-tap Ctrl to ${settings.autoSend ? 'send' : 'finish'}, Esc to cancel`}
        />
      </>
    );
  }
  const busyLabel = phase === 'starting' ? 'Opening the microphone…' : 'Transcribing…';
  return (
    <Button
      label="Dictate"
      icon={mic}
      onClick={toggle}
      busy={phase !== 'idle'}
      busyLabel={busyLabel}
      hint={phase === 'idle' ? null : busyLabel}
    />
  );
}
