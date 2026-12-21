import { access, readFile, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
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
    sessions: { isAlive: vi.fn(() => true), sendPrompt: vi.fn(), write: vi.fn() },
    recordPrompt: vi.fn(),
    transcribe: vi.fn(() => Promise.resolve(' hello there\n')),
    log: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
    ...over,
  };
  return { deps, dictation: new Dictation(deps) };
}

const audio = new Uint8Array([1, 2, 3]);

describe('Dictation', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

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
    { name: 'select', change: (d: Dictation) => d.select('Tiny') },
    { name: 'setAutoSend', change: (d: Dictation) => d.setAutoSend(false) },
  ])('$name tells listeners and logs when saving fails', async ({ change }) => {
    // given
    const saveChoice = vi.fn(() => Promise.reject(new Error('writing state: disk full')));
    const { deps, dictation } = setup({ saveChoice });
    const changed = vi.fn();
    dictation.onChanged(changed);
    // when
    const result = change(dictation);
    // then
    await expect(result).rejects.toThrow('writing state: disk full');
    expect(changed).toHaveBeenCalledTimes(1);
    expect(deps.log.warn).toHaveBeenCalledWith('session', 'failed', {
      operation: 'saveDictationChoice',
      error: 'writing state: disk full',
    });
  });

  test('a menu click that fails to save leaves no unhandled rejection', async () => {
    // given
    const saveChoice = vi.fn(() => Promise.reject(new Error('writing state: disk full')));
    const { deps, dictation } = setup({ saveChoice });
    const items = dictation.menu(vi.fn());
    // when
    items.find((i) => i.label === 'Tiny')?.click?.({} as never, undefined, {});
    items.find((i) => i.label === 'Send automatically')?.click?.({ checked: false } as never, undefined, {});
    await new Promise((resolve) => setTimeout(resolve, 0));
    // then
    expect(deps.log.warn).toHaveBeenCalledTimes(2);
  });

  test.each([
    { autoSend: true, used: 'sendPrompt', unused: 'write' },
    { autoSend: false, used: 'write', unused: 'sendPrompt' },
  ] as const)('dictate with autoSend $autoSend types the text into the session', async ({ autoSend, used, unused }) => {
    // given
    const { deps, dictation } = setup({}, { transcriber: 'Tiny', autoSend });
    // when
    const text = await dictation.dictate('tab-1', audio);
    // then
    expect(text).toBe('hello there');
    expect(deps.transcribe).toHaveBeenCalledWith(transcriber('Tiny'), expect.stringMatching(/audio\.webm$/));
    expect(deps.sessions[used]).toHaveBeenCalledWith('tab-1', 'hello there');
    expect(deps.sessions[unused]).not.toHaveBeenCalled();
    expect(deps.recordPrompt).toHaveBeenCalledWith('tab-1', 'hello there');
  });

  test.each([{ autoSend: true }, { autoSend: false }])(
    'dictate with autoSend $autoSend fails when the session ended before the text was ready',
    async ({ autoSend }) => {
      // given
      const sessions = { isAlive: vi.fn(() => false), sendPrompt: vi.fn(), write: vi.fn() };
      const { deps, dictation } = setup({ sessions }, { transcriber: 'Tiny', autoSend });
      // when
      const result = dictation.dictate('tab-1', audio);
      // then
      await expect(result).rejects.toThrow('sending dictation: the session has ended');
      expect(sessions.isAlive).toHaveBeenCalledWith('tab-1');
      expect(sessions.sendPrompt).not.toHaveBeenCalled();
      expect(sessions.write).not.toHaveBeenCalled();
      expect(deps.recordPrompt).not.toHaveBeenCalled();
      expect(deps.log.warn).toHaveBeenCalledWith('session', 'failed', {
        operation: 'dictate',
        tabId: 'tab-1',
        transcriber: 'Tiny',
        error: 'sending dictation: the session has ended',
      });
    },
  );

  test('transcribe returns the text without touching any session', async () => {
    // given
    const sessions = { isAlive: vi.fn(() => false), sendPrompt: vi.fn(), write: vi.fn() };
    const { deps, dictation } = setup({ sessions, transcribe: () => Promise.resolve(' plan the vault ') });
    // when
    const text = await dictation.transcribe(audio);
    // then
    expect(text).toBe('plan the vault');
    expect(sessions.sendPrompt).not.toHaveBeenCalled();
    expect(sessions.write).not.toHaveBeenCalled();
    expect(deps.recordPrompt).not.toHaveBeenCalled();
    expect(deps.log.warn).not.toHaveBeenCalled();
  });

  test('dictate keeps the recording private and logs only the length', async () => {
    // given
    const modes: number[] = [];
    const transcribe = vi.fn(async (_t: TranscriberConfig, p: string) => {
      modes.push((await stat(p)).mode & 0o777, (await stat(dirname(p))).mode & 0o777);
      return 'hello there';
    });
    const { deps, dictation } = setup({ transcribe });
    // when
    await dictation.dictate('tab-1', audio);
    // then
    expect(modes).toEqual([0o600, 0o700]);
    expect(deps.log.info).toHaveBeenCalledWith('session', 'dictation transcribed', {
      tabId: 'tab-1',
      transcriber: 'Large',
      length: 11,
    });
    expect(JSON.stringify(vi.mocked(deps.log.info).mock.calls)).not.toContain('hello there');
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
    expect(deps.log.warn).toHaveBeenCalledWith('session', 'failed', {
      operation: 'dictate',
      tabId: 'tab-1',
      transcriber: 'Large',
      error: 'transcribing with Large: boom',
    });
  });

  test('dictate logs when it cannot save the recording', async () => {
    // given
    vi.stubEnv('TMPDIR', '/nonexistent-maple-dictation');
    const { deps, dictation } = setup();
    // when
    const result = dictation.dictate('tab-1', audio);
    // then
    await expect(result).rejects.toThrow('ENOENT');
    expect(deps.transcribe).not.toHaveBeenCalled();
    const [scope, msg, fields] = vi.mocked(deps.log.warn).mock.calls[0] ?? [];
    expect([scope, msg]).toEqual(['session', 'failed']);
    expect(fields).toMatchObject({ operation: 'dictate', tabId: 'tab-1', transcriber: 'Large' });
    expect(String(fields?.error)).toContain('ENOENT');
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
    expect(deps.recordPrompt).not.toHaveBeenCalled();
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
