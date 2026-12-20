import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { fakeMaple } from '../../testing/fakeMaple';
import { useDictation } from './useDictation';

class FakeRecorder {
  static last: FakeRecorder | null = null;
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  mimeType = 'audio/webm';
  started = false;

  constructor(readonly stream: unknown) {
    FakeRecorder.last = this;
  }

  start(): void {
    this.started = true;
  }

  stop(): void {
    this.ondataavailable?.({ data: new Blob([new Uint8Array([1, 2, 3])]) });
    this.onstop?.();
  }
}

const stopTrack = vi.fn();
const stream = { getTracks: () => [{ stop: stopTrack }] };

function setup(
  over: {
    getUserMedia?: () => Promise<unknown>;
    dictate?: () => Promise<string>;
    into?: ((text: string) => void) | null;
  } = {},
) {
  const dictate = vi.fn(over.dictate ?? (() => Promise.resolve('hello')));
  const transcribe = vi.fn(() => Promise.resolve('plan the vault'));
  const getUserMedia = vi.fn(over.getUserMedia ?? (() => Promise.resolve(stream)));
  window.maple = fakeMaple({ dictation: { dictate, transcribe } });
  Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia } });
  vi.stubGlobal('MediaRecorder', FakeRecorder);
  const into = over.into ?? null;
  return { dictate, transcribe, getUserMedia, hook: renderHook(() => useDictation('tab-1', into)) };
}

describe('useDictation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    FakeRecorder.last = null;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('toggle starts listening on the microphone', async () => {
    // given
    const { getUserMedia, hook } = setup();
    // when
    act(() => {
      hook.result.current.toggle();
    });
    // then
    await waitFor(() => {
      expect(hook.result.current.phase).toBe('listening');
    });
    expect(getUserMedia).toHaveBeenCalledWith({ audio: true });
    expect(FakeRecorder.last?.started).toBe(true);
  });

  test('a second toggle transcribes the recording for the tab and goes idle', async () => {
    // given
    const { dictate, hook } = setup();
    act(() => {
      hook.result.current.toggle();
    });
    await waitFor(() => {
      expect(hook.result.current.phase).toBe('listening');
    });
    // when
    act(() => {
      hook.result.current.toggle();
    });
    // then
    await waitFor(() => {
      expect(hook.result.current.phase).toBe('idle');
    });
    expect(dictate).toHaveBeenCalledWith('tab-1', new Uint8Array([1, 2, 3]));
    expect(stopTrack).toHaveBeenCalled();
    expect(hook.result.current.notice).toBeNull();
  });

  test('with a text target the words go to it instead of the session', async () => {
    // given
    const into = vi.fn();
    const { dictate, transcribe, hook } = setup({ into });
    act(() => {
      hook.result.current.toggle();
    });
    await waitFor(() => {
      expect(hook.result.current.phase).toBe('listening');
    });
    // when
    act(() => {
      hook.result.current.toggle();
    });
    // then
    await waitFor(() => {
      expect(into).toHaveBeenCalledWith('plan the vault');
    });
    expect(transcribe).toHaveBeenCalledWith(new Uint8Array([1, 2, 3]));
    expect(dictate).not.toHaveBeenCalled();
  });

  test('cancel stops listening without transcribing', async () => {
    // given
    const { dictate, hook } = setup();
    act(() => {
      hook.result.current.toggle();
    });
    await waitFor(() => {
      expect(hook.result.current.phase).toBe('listening');
    });
    // when
    act(() => {
      hook.result.current.cancel();
    });
    // then
    expect(hook.result.current.phase).toBe('idle');
    expect(stopTrack).toHaveBeenCalled();
    expect(dictate).not.toHaveBeenCalled();
  });

  test.each([
    {
      name: 'the microphone is refused',
      over: { getUserMedia: () => Promise.reject(new Error('Permission denied')) },
      want: { tone: 'danger', text: 'opening the microphone: Permission denied' },
    },
  ])('shows a notice when $name', async ({ over, want }) => {
    // given
    const { hook } = setup(over);
    // when
    act(() => {
      hook.result.current.toggle();
    });
    // then
    await waitFor(() => {
      expect(hook.result.current.notice).toEqual(want);
    });
    expect(hook.result.current.phase).toBe('idle');
  });

  test.each([
    {
      name: 'transcribing fails',
      dictate: () => Promise.reject(new Error('transcribing with Whisper: boom')),
      want: { tone: 'danger', text: 'transcribing with Whisper: boom' },
    },
    {
      name: 'no speech was heard',
      dictate: () => Promise.resolve(''),
      want: { tone: 'info', text: 'Heard no speech' },
    },
  ])('shows a notice when $name', async ({ dictate, want }) => {
    // given
    const { hook } = setup({ dictate });
    act(() => {
      hook.result.current.toggle();
    });
    await waitFor(() => {
      expect(hook.result.current.phase).toBe('listening');
    });
    // when
    act(() => {
      hook.result.current.toggle();
    });
    // then
    await waitFor(() => {
      expect(hook.result.current.notice).toEqual(want);
    });
    expect(hook.result.current.phase).toBe('idle');
  });

  test('dismiss clears the notice', async () => {
    // given
    const { hook } = setup({ getUserMedia: () => Promise.reject(new Error('Permission denied')) });
    act(() => {
      hook.result.current.toggle();
    });
    await waitFor(() => {
      expect(hook.result.current.notice).not.toBeNull();
    });
    // when
    act(() => {
      hook.result.current.dismiss();
    });
    // then
    expect(hook.result.current.notice).toBeNull();
  });

  test('unmounting while listening releases the microphone', async () => {
    // given
    const { dictate, hook } = setup();
    act(() => {
      hook.result.current.toggle();
    });
    await waitFor(() => {
      expect(hook.result.current.phase).toBe('listening');
    });
    // when
    hook.unmount();
    // then
    expect(stopTrack).toHaveBeenCalled();
    expect(dictate).not.toHaveBeenCalled();
  });
});
