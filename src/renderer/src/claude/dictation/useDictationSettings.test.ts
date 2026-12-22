import { act, renderHook, waitFor } from '@testing-library/react';
import type { DictationSettings } from '@shared/types/dictation/dictationSettings';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import { useDictationSettings } from './useDictationSettings';

const FIRST: DictationSettings = { transcribers: ['Large'], transcriber: 'Large', autoSend: true };
const NEXT: DictationSettings = { transcribers: ['Large', 'Tiny'], transcriber: 'Tiny', autoSend: false };

function setup(settings: () => Promise<DictationSettings>) {
  let push: (s: DictationSettings) => void = () => undefined;
  const unsubscribe = vi.fn();
  fakeMaple({
    dictation: {
      settings: vi.fn(settings),
      onSettings: vi.fn((cb: (s: DictationSettings) => void) => {
        push = cb;
        return unsubscribe;
      }),
    },
  });
  const { result, unmount } = renderHook(() => useDictationSettings());
  return {
    result,
    unmount,
    unsubscribe,
    push: (s: DictationSettings) => {
      act(() => {
        push(s);
      });
    },
  };
}

describe('useDictationSettings', () => {
  test('loads the settings, then follows changes', async () => {
    // given
    const { result, push } = setup(() => Promise.resolve(FIRST));
    await waitFor(() => {
      expect(result.current).toEqual(FIRST);
    });
    // when
    push(NEXT);
    // then
    expect(result.current).toEqual(NEXT);
  });

  test('unmounting stops following changes', () => {
    // given
    const { unmount, unsubscribe } = setup(() => Promise.resolve(FIRST));
    // when
    unmount();
    // then
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  test('a change that arrives before the first load wins', async () => {
    // given
    let load: (s: DictationSettings) => void = () => undefined;
    const { result, push } = setup(
      () =>
        new Promise((resolve) => {
          load = resolve;
        }),
    );
    push(NEXT);
    // when
    await act(async () => {
      load(FIRST);
      await Promise.resolve();
    });
    // then
    expect(result.current).toEqual(NEXT);
  });
});
