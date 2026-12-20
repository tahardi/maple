import { access } from 'node:fs/promises';
import { readFile } from 'node:fs/promises';
import { describe, expect, test, vi } from 'vitest';
import type { DictationChoice } from '@shared/types/dictation/dictationChoice';
import type { TranscriberConfig } from '@shared/types/config/transcriberConfig';
import { Dictation, type DictationDeps } from './Dictation';

function transcriber(name: string): TranscriberConfig {
  return { name, kind: 'whisper-cli', command: '/w/cli', model: '/w/m', ffmpeg: 'ffmpeg', timeoutSeconds: 30 };
}

function setup(over: Partial<DictationDeps> = {}, start: DictationChoice = { transcriber: null, autoSend: true }) {
  let choice = start;
  const deps: DictationDeps = {
    transcribers: () => [transcriber('Large'), transcriber('Tiny')],
    choice: () => choice,
    saveChoice: vi.fn((next: DictationChoice) => {
      choice = next;
      return Promise.resolve();
    }),
    sessions: { sendPrompt: vi.fn(), write: vi.fn() },
    transcribe: vi.fn(() => Promise.resolve(' hello there\n')),
    log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ...over,
  };
  return { deps, dictation: new Dictation(deps) };
}

const audio = new Uint8Array([1, 2, 3]);

describe('Dictation', () => {
  test.each([
    { name: 'the first transcriber when none is saved', saved: null, want: 'Large' },
    { name: 'the saved transcriber', saved: 'Tiny', want: 'Tiny' },
    { name: 'the first transcriber when the saved one left config', saved: 'Gone', want: 'Large' },
  ])('settings picks $name', ({ saved, want }) => {
    // given
    const { dictation } = setup({}, { transcriber: saved, autoSend: false });
    // when
    const settings = dictation.settings();
    // then
    expect(settings).toEqual({ transcribers: ['Large', 'Tiny'], transcriber: want, autoSend: false });
  });

  test('settings has no transcriber when config lists none', () => {
    // given
    const { dictation } = setup({ transcribers: () => [] });
    // when
    const settings = dictation.settings();
    // then
    expect(settings.transcriber).toBeNull();
  });

  test('select saves the choice and tells listeners', async () => {
    // given
    const { deps, dictation } = setup();
    const changed = vi.fn();
    dictation.onChanged(changed);
    // when
    await dictation.select('Tiny');
    // then
    expect(deps.saveChoice).toHaveBeenCalledWith({ transcriber: 'Tiny', autoSend: true });
    expect(changed).toHaveBeenCalledTimes(1);
  });

  test('setAutoSend saves the choice and tells listeners', async () => {
    // given
    const { deps, dictation } = setup();
    const changed = vi.fn();
    dictation.onChanged(changed);
    // when
    await dictation.setAutoSend(false);
    // then
    expect(deps.saveChoice).toHaveBeenCalledWith({ transcriber: null, autoSend: false });
    expect(changed).toHaveBeenCalledTimes(1);
  });

  test.each([
    { autoSend: true, sent: 1, written: 0 },
    { autoSend: false, sent: 0, written: 1 },
  ])('dictate with autoSend $autoSend types the text into the session', async ({ autoSend, sent, written }) => {
    // given
    const { deps, dictation } = setup({}, { transcriber: 'Tiny', autoSend });
    // when
    const text = await dictation.dictate('tab-1', audio);
    // then
    expect(text).toBe('hello there');
    expect(deps.transcribe).toHaveBeenCalledWith(transcriber('Tiny'), expect.stringMatching(/audio\.webm$/));
    expect(deps.sessions.sendPrompt).toHaveBeenCalledTimes(sent);
    expect(deps.sessions.write).toHaveBeenCalledTimes(written);
    if (sent === 1) {
      expect(deps.sessions.sendPrompt).toHaveBeenCalledWith('tab-1', 'hello there');
    } else {
      expect(deps.sessions.write).toHaveBeenCalledWith('tab-1', 'hello there');
    }
  });

  test('dictate hands the transcriber the audio and removes it afterwards', async () => {
    // given
    let path = '';
    let seen: Buffer | null = null;
    const transcribe = vi.fn(async (_t: TranscriberConfig, p: string) => {
      path = p;
      seen = await readFile(p);
      return 'hi';
    });
    const { dictation } = setup({ transcribe });
    // when
    await dictation.dictate('tab-1', audio);
    // then
    expect(seen).toEqual(Buffer.from(audio));
    await expect(access(path)).rejects.toThrow();
  });

  test('dictate removes the audio when transcribing fails', async () => {
    // given
    let path = '';
    const transcribe = vi.fn((_t: TranscriberConfig, p: string) => {
      path = p;
      return Promise.reject(new Error('transcribing with Large: boom'));
    });
    const { deps, dictation } = setup({ transcribe });
    // when
    const result = dictation.dictate('tab-1', audio);
    // then
    await expect(result).rejects.toThrow('transcribing with Large: boom');
    await expect(access(path)).rejects.toThrow();
    expect(deps.sessions.sendPrompt).not.toHaveBeenCalled();
  });

  test('dictate sends nothing when no speech was heard', async () => {
    // given
    const { deps, dictation } = setup({ transcribe: () => Promise.resolve('[BLANK_AUDIO]') });
    // when
    const text = await dictation.dictate('tab-1', audio);
    // then
    expect(text).toBe('');
    expect(deps.sessions.sendPrompt).not.toHaveBeenCalled();
    expect(deps.sessions.write).not.toHaveBeenCalled();
  });

  test('transcribe returns the text without touching any session', async () => {
    // given
    const { deps, dictation } = setup({ transcribe: () => Promise.resolve(' plan the vault ') });
    // when
    const text = await dictation.transcribe(audio);
    // then
    expect(text).toBe('plan the vault');
    expect(deps.sessions.sendPrompt).not.toHaveBeenCalled();
    expect(deps.sessions.write).not.toHaveBeenCalled();
  });

  test('dictate throws when config lists no transcriber', async () => {
    // given
    const { dictation } = setup({ transcribers: () => [] });
    // when
    const result = dictation.dictate('tab-1', audio);
    // then
    await expect(result).rejects.toThrow('transcribing: no transcribers are set up in config');
  });

  test('menu lists transcribers as radio items and toggles auto-send', async () => {
    // given
    const toggle = vi.fn();
    const { deps, dictation } = setup({}, { transcriber: 'Tiny', autoSend: true });
    // when
    const items = dictation.menu(toggle);
    items.find((i) => i.label === 'Large')?.click?.({} as never, undefined, {});
    items.find((i) => i.label === 'Send automatically')?.click?.({ checked: false } as never, undefined, {});
    items.find((i) => i.label?.startsWith('Start or stop'))?.click?.({} as never, undefined, {});
    await Promise.resolve();
    // then
    expect(items.filter((i) => i.type === 'radio').map((i) => [i.label, i.checked])).toEqual([
      ['Large', false],
      ['Tiny', true],
    ]);
    expect(items.find((i) => i.label === 'Send automatically')?.checked).toBe(true);
    expect(deps.saveChoice).toHaveBeenCalledWith({ transcriber: 'Large', autoSend: true });
    expect(deps.saveChoice).toHaveBeenLastCalledWith({ transcriber: 'Large', autoSend: false });
    expect(toggle).toHaveBeenCalledTimes(1);
  });

  test('menu says when config lists no transcriber', () => {
    // given
    const { dictation } = setup({ transcribers: () => [] });
    // when
    const items = dictation.menu(vi.fn());
    // then
    expect(items.find((i) => i.label === 'No transcribers in config')?.enabled).toBe(false);
  });
});
