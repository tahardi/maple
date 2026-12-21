import { StrictMode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import { useDictation } from './useDictation';

class FakeRecorder {
  static readonly all: FakeRecorder[] = [];
  static startError: Error | null = null;
  static bytes = [1, 2, 3];
  static slowStop = false;
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  mimeType = 'audio/webm';
  started = false;

  constructor(readonly stream: unknown) {
    FakeRecorder.all.push(this);
  }

  start(): void {
    if (FakeRecorder.startError !== null) {
      throw FakeRecorder.startError;
    }
    this.started = true;
  }

  stop(): void {
    if (!FakeRecorder.slowStop) {
      this.finish();
    }
  }

  finish(): void {
    this.ondataavailable?.({ data: new Blob([new Uint8Array(FakeRecorder.bytes)]) });
    this.onstop?.();
  }
}

const stopTrack = vi.fn();
const stream = { getTracks: () => [{ stop: stopTrack }] };

type Into = ((text: string) => void) | null;

type Overrides = {
  getUserMedia?: () => Promise<unknown>;
  dictate?: () => Promise<string>;
  transcribe?: () => Promise<string>;
  into?: Into;
  strict?: boolean;
};

function setup({ getUserMedia, dictate, transcribe, into = null, strict = false }: Overrides = {}) {
  const fakeDictate = vi.fn(dictate ?? (() => Promise.resolve('hello')));
  const fakeGetUserMedia = vi.fn(getUserMedia ?? (() => Promise.resolve(stream)));
  const fakeTranscribe = vi.fn(transcribe ?? (() => Promise.resolve('plan the vault')));
  fakeMaple({ dictation: { dictate: fakeDictate, transcribe: fakeTranscribe } });
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: fakeGetUserMedia },
  });
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  const hook = renderHook((props: { into: Into }) => useDictation('tab-1', props.into), {
    initialProps: { into },
    ...(strict ? { wrapper: StrictMode } : {}),
  });
  return {
    dictate: fakeDictate,
    transcribe: fakeTranscribe,
    getUserMedia: fakeGetUserMedia,
    hook,
    press: (name: 'toggle' | 'cancel' | 'dismiss') => {
      act(() => {
        hook.result.current[name]();
      });
    },
    reach: (phase: string) =>
      waitFor(() => {
        expect(hook.result.current.phase).toBe(phase);
      }),
  };
}

function slowMicrophone() {
  const opens: ((s: unknown) => void)[] = [];
  return {
    getUserMedia: () =>
      new Promise((resolve) => {
        opens.push(resolve);
      }),
    open: (n: number) =>
      act(async () => {
        opens[n]?.(stream);
        await Promise.resolve();
      }),
  };
}

describe('useDictation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    FakeRecorder.all.length = 0;
    FakeRecorder.startError = null;
    FakeRecorder.bytes = [1, 2, 3];
    FakeRecorder.slowStop = false;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('toggle starts listening on the microphone', async () => {
    // given
    const { getUserMedia, press, reach } = setup();
    // when
    press('toggle');
    // then
    await reach('listening');
    expect(getUserMedia).toHaveBeenCalledWith({ audio: true });
    expect(FakeRecorder.all.map((r) => r.started)).toEqual([true]);
  });

  test.each([
    { name: 'a second toggle', strict: false },
    { name: 'a second toggle in strict mode', strict: true },
  ])('$name transcribes the recording for the tab and goes idle', async ({ strict }) => {
    // given
    const { dictate, hook, press, reach } = setup({ strict });
    press('toggle');
    await reach('listening');
    // when
    press('toggle');
    // then
    await reach('idle');
    expect(dictate).toHaveBeenCalledWith('tab-1', new Uint8Array([1, 2, 3]));
    expect(stopTrack).toHaveBeenCalledTimes(1);
    expect(hook.result.current.notice).toBeNull();
  });

  test('with a text target the words go to it instead of the session', async () => {
    // given
    const into = vi.fn();
    const { dictate, transcribe, press, reach } = setup({ into });
    press('toggle');
    await reach('listening');
    // when
    press('toggle');
    // then
    await reach('idle');
    expect(into).toHaveBeenCalledWith('plan the vault');
    expect(transcribe).toHaveBeenCalledWith(new Uint8Array([1, 2, 3]));
    expect(dictate).not.toHaveBeenCalled();
  });

  test('a new text target while listening gets the words without a second recording', async () => {
    // given
    const into = vi.fn();
    const { getUserMedia, hook, press, reach } = setup({ into: vi.fn() });
    press('toggle');
    await reach('listening');
    // when
    hook.rerender({ into });
    press('toggle');
    // then
    await reach('idle');
    expect(into).toHaveBeenCalledWith('plan the vault');
    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });

  test('closing the text target while listening throws the recording away', async () => {
    // given
    const { dictate, transcribe, hook, press, reach } = setup({ into: vi.fn() });
    press('toggle');
    await reach('listening');
    // when
    hook.rerender({ into: null });
    // then
    await reach('idle');
    expect(stopTrack).toHaveBeenCalledTimes(1);
    expect(transcribe).not.toHaveBeenCalled();
    expect(dictate).not.toHaveBeenCalled();
  });

  test('closing the text target before the recorder finishes never sends the words to the session', async () => {
    // given
    FakeRecorder.slowStop = true;
    const { dictate, hook, press, reach } = setup({ into: vi.fn() });
    press('toggle');
    await reach('listening');
    press('toggle');
    hook.rerender({ into: null });
    // when
    act(() => {
      FakeRecorder.all[0]?.finish();
    });
    // then
    await reach('idle');
    expect(dictate).not.toHaveBeenCalled();
  });

  test.each([
    { name: 'closed', reopen: false },
    { name: 'closed and another one opened', reopen: true },
  ])('words transcribed after the text target $name are dropped', async ({ reopen }) => {
    // given
    let finish: (text: string) => void = () => undefined;
    const into = vi.fn();
    const next = vi.fn();
    const { transcribe, hook, press, reach } = setup({
      into,
      transcribe: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    });
    press('toggle');
    await reach('listening');
    press('toggle');
    await waitFor(() => {
      expect(transcribe).toHaveBeenCalledTimes(1);
    });
    hook.rerender({ into: null });
    hook.rerender({ into: reopen ? next : null });
    // when
    finish('too late');
    // then
    await reach('idle');
    expect(into).not.toHaveBeenCalled();
    expect(next).not.toHaveBeenCalled();
  });

  test('a recorder that stops by itself still gives its words to the text target', async () => {
    // given
    const into = vi.fn();
    const { press, reach } = setup({ into });
    press('toggle');
    await reach('listening');
    // when
    act(() => {
      FakeRecorder.all[0]?.finish();
    });
    // then
    await reach('idle');
    expect(into).toHaveBeenCalledWith('plan the vault');
  });

  test('cancel stops listening without transcribing', async () => {
    // given
    const { dictate, hook, press, reach } = setup();
    press('toggle');
    await reach('listening');
    // when
    press('cancel');
    // then
    expect(hook.result.current.phase).toBe('idle');
    expect(stopTrack).toHaveBeenCalledTimes(1);
    expect(dictate).not.toHaveBeenCalled();
  });

  test('cancel while starting releases the microphone once it opens', async () => {
    // given
    const microphone = slowMicrophone();
    const { hook, press } = setup(microphone);
    press('toggle');
    press('cancel');
    // when
    await microphone.open(0);
    // then
    expect(hook.result.current.phase).toBe('idle');
    expect(stopTrack).toHaveBeenCalledTimes(1);
    expect(FakeRecorder.all).toHaveLength(0);
  });

  test('starting again after a cancel records only once', async () => {
    // given
    const microphone = slowMicrophone();
    const { press, reach } = setup(microphone);
    press('toggle');
    press('cancel');
    press('toggle');
    // when
    await microphone.open(0);
    await microphone.open(1);
    // then
    await reach('listening');
    expect(FakeRecorder.all).toHaveLength(1);
    expect(stopTrack).toHaveBeenCalledTimes(1);
  });

  test.each([
    {
      name: 'the microphone is refused',
      over: { getUserMedia: () => Promise.reject(new Error('Permission denied')) },
      startError: null,
      toggles: 1,
      want: { tone: 'danger', text: 'opening the microphone: Permission denied' },
    },
    {
      name: 'the recorder does not start',
      over: {},
      startError: new Error('no codec'),
      toggles: 1,
      want: { tone: 'danger', text: 'opening the microphone: no codec' },
    },
    {
      name: 'transcribing fails',
      over: { dictate: () => Promise.reject(new Error('transcribing with Whisper: boom')) },
      startError: null,
      toggles: 2,
      want: { tone: 'danger', text: 'transcribing with Whisper: boom' },
    },
    {
      name: 'no speech was heard',
      over: { dictate: () => Promise.resolve('') },
      startError: null,
      toggles: 2,
      want: { tone: 'info', text: 'Heard no speech' },
    },
  ])('shows a notice when $name', async ({ over, startError, toggles, want }) => {
    // given
    FakeRecorder.startError = startError;
    const { hook, press, reach } = setup(over);
    // when
    press('toggle');
    if (toggles === 2) {
      await reach('listening');
      press('toggle');
    }
    // then
    await waitFor(() => {
      expect(hook.result.current.notice).toEqual(want);
    });
    expect(hook.result.current.phase).toBe('idle');
    expect(stopTrack).toHaveBeenCalledTimes('getUserMedia' in over ? 0 : 1);
  });

  test('an empty recording shows a notice and is never transcribed', async () => {
    // given
    FakeRecorder.bytes = [];
    const { dictate, hook, press, reach } = setup();
    press('toggle');
    await reach('listening');
    // when
    press('toggle');
    // then
    await reach('idle');
    expect(hook.result.current.notice).toEqual({ tone: 'info', text: 'Heard no speech' });
    expect(dictate).not.toHaveBeenCalled();
  });

  test('toggle while starting does nothing', () => {
    // given
    const { getUserMedia, hook, press } = setup(slowMicrophone());
    press('toggle');
    // when
    press('toggle');
    // then
    expect(hook.result.current.phase).toBe('starting');
    expect(getUserMedia).toHaveBeenCalledTimes(1);
  });

  test.each([{ action: 'toggle' as const }, { action: 'cancel' as const }])(
    '$action while transcribing does nothing',
    async ({ action }) => {
      // given
      const { dictate, getUserMedia, hook, press, reach } = setup({ dictate: () => new Promise(() => undefined) });
      press('toggle');
      await reach('listening');
      press('toggle');
      await waitFor(() => {
        expect(dictate).toHaveBeenCalledTimes(1);
      });
      // when
      press(action);
      // then
      expect(hook.result.current.phase).toBe('transcribing');
      expect(getUserMedia).toHaveBeenCalledTimes(1);
    },
  );

  test('starting again clears the last notice', async () => {
    // given
    const { hook, press, reach } = setup({ dictate: () => Promise.resolve('') });
    press('toggle');
    await reach('listening');
    press('toggle');
    await reach('idle');
    expect(hook.result.current.notice).not.toBeNull();
    // when
    press('toggle');
    // then
    await reach('listening');
    expect(hook.result.current.notice).toBeNull();
  });

  test('dismiss clears the notice', async () => {
    // given
    const { hook, press } = setup({ getUserMedia: () => Promise.reject(new Error('Permission denied')) });
    press('toggle');
    await waitFor(() => {
      expect(hook.result.current.notice).not.toBeNull();
    });
    // when
    press('dismiss');
    // then
    expect(hook.result.current.notice).toBeNull();
  });

  test('unmounting while listening releases the microphone', async () => {
    // given
    const { dictate, hook, press, reach } = setup();
    press('toggle');
    await reach('listening');
    // when
    hook.unmount();
    // then
    expect(stopTrack).toHaveBeenCalledTimes(1);
    expect(dictate).not.toHaveBeenCalled();
  });

  test('unmounting while starting releases the microphone once it opens', async () => {
    // given
    const microphone = slowMicrophone();
    const { hook, press } = setup(microphone);
    press('toggle');
    hook.unmount();
    // when
    await microphone.open(0);
    // then
    expect(stopTrack).toHaveBeenCalledTimes(1);
    expect(FakeRecorder.all).toHaveLength(0);
  });
});
