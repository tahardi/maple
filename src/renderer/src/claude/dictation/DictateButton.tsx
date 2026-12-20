import { Button } from '@renderer/shell/blocks/Button';
import type { DictationSettings } from '@shared/types/dictation/dictationSettings';
import type { Dictation } from './useDictation';

type DictateButtonProps = { dictation: Dictation; settings: DictationSettings };

export function DictateButton({ dictation, settings }: DictateButtonProps) {
  const { phase, toggle, cancel } = dictation;
  if (settings.transcriber === null) {
    return <Button label="Dictate" disabled reason="Add a transcriber to config to dictate" />;
  }
  if (phase === 'listening') {
    const finish = settings.autoSend ? 'send' : 'finish';
    return (
      <>
        <Button
          label="Stop dictation"
          variant="danger"
          onClick={toggle}
          hint={`Listening. Double-tap Ctrl to ${finish}, Esc to cancel`}
        />
        <Button label="Cancel" onClick={cancel} />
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
