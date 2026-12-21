import type { BrowserWindow, IpcMainInvokeEvent } from 'electron';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { Dictation } from '@main/dictation/Dictation';
import type { IpcDeps } from './index';
import { registerDictation } from './dictation';

type Handler = (event: IpcMainInvokeEvent, ...args: unknown[]) => unknown;

const { handle } = vi.hoisted(() => ({
  handle: vi.fn<(channel: string, handler: Handler) => void>(),
}));

vi.mock('electron', () => ({ ipcMain: { handle } }));

const SETTINGS = { transcribers: ['Whisper'], transcriber: 'Whisper', autoSend: true };

const BAD_AUDIO = [
  { name: 'empty audio', audio: new Uint8Array() },
  { name: 'audio over 25 MB', audio: new Uint8Array(25 * 1024 * 1024 + 1) },
  { name: 'text instead of audio', audio: 'hello' },
];

function setup() {
  let changed: () => void = () => undefined;
  const dictation = {
    settings: vi.fn(() => SETTINGS),
    dictate: vi.fn(() => Promise.resolve('hello')),
    transcribe: vi.fn(() => Promise.resolve('hello')),
    onChanged: vi.fn((cb: () => void) => {
      changed = cb;
    }),
  };
  const sendToWindow = vi.fn();
  const win = { isDestroyed: () => false, webContents: { send: sendToWindow } } as unknown as BrowserWindow;
  registerDictation({ window: () => win, dictation: dictation as unknown as Dictation } as IpcDeps);
  return {
    dictation,
    sendToWindow,
    changed: () => {
      changed();
    },
  };
}

function handler(channel: string): Handler {
  const call = handle.mock.calls.find(([name]) => name === channel);
  if (!call) {
    throw new Error(`finding handler: ${channel} is not registered`);
  }
  return call[1];
}

describe('registerDictation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  test('dictation:settings returns the settings', () => {
    // given
    setup();
    // when
    const got = handler('dictation:settings')({} as IpcMainInvokeEvent);
    // then
    expect(got).toEqual(SETTINGS);
  });

  test('dictation:dictate passes the tab and audio on', async () => {
    // given
    const { dictation } = setup();
    const audio = new Uint8Array([1, 2, 3]);
    // when
    const got = await handler('dictation:dictate')({} as IpcMainInvokeEvent, 't1', audio);
    // then
    expect(dictation.dictate).toHaveBeenCalledWith('t1', audio);
    expect(got).toBe('hello');
  });

  test.each(BAD_AUDIO)('dictation:dictate refuses $name', ({ audio }) => {
    // given
    const { dictation } = setup();
    // when
    const call = () => handler('dictation:dictate')({} as IpcMainInvokeEvent, 't1', audio);
    // then
    expect(call).toThrow('handling dictation:dictate: arguments are invalid');
    expect(dictation.dictate).not.toHaveBeenCalled();
  });

  test('dictation:transcribe passes the audio on', async () => {
    // given
    const { dictation } = setup();
    const audio = new Uint8Array([1, 2, 3]);
    // when
    const got = await handler('dictation:transcribe')({} as IpcMainInvokeEvent, audio);
    // then
    expect(dictation.transcribe).toHaveBeenCalledWith(audio);
    expect(got).toBe('hello');
  });

  test.each(BAD_AUDIO)('dictation:transcribe refuses $name', ({ audio }) => {
    // given
    const { dictation } = setup();
    // when
    const call = () => handler('dictation:transcribe')({} as IpcMainInvokeEvent, audio);
    // then
    expect(call).toThrow('handling dictation:transcribe: arguments are invalid');
    expect(dictation.transcribe).not.toHaveBeenCalled();
  });

  test('a settings change is sent to the window', () => {
    // given
    const { sendToWindow, changed } = setup();
    // when
    changed();
    // then
    expect(sendToWindow).toHaveBeenCalledWith('dictation:settings', SETTINGS);
  });
});
