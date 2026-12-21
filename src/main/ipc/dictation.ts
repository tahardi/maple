import { z } from 'zod';
import type { IpcDeps } from './index';
import { tabIdArg } from './args';
import { emit } from './emit';
import { handle } from './handle';

const MAX_AUDIO_BYTES = 25 * 1024 * 1024;

const audioArg = z
  .instanceof(Uint8Array)
  .refine((audio) => audio.byteLength > 0 && audio.byteLength <= MAX_AUDIO_BYTES, 'must be 1 byte to 25 MB');

export function registerDictation({ dictation, window }: IpcDeps): void {
  handle('dictation', 'settings', z.tuple([]), () => dictation.settings());
  handle('dictation', 'dictate', z.tuple([tabIdArg, audioArg]), (tabId, audio) => dictation.dictate(tabId, audio));
  handle('dictation', 'transcribe', z.tuple([audioArg]), (audio) => dictation.transcribe(audio));
  dictation.onChanged(() => {
    emit(window(), 'dictation', 'onSettings', dictation.settings());
  });
}
