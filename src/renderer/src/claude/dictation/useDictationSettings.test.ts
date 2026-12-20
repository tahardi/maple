import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import type { DictationSettings } from '@shared/types/dictation/dictationSettings';
import { fakeMaple } from '../../testing/fakeMaple';
import { useDictationSettings } from './useDictationSettings';

const FIRST: DictationSettings = { transcribers: ['Large'], transcriber: 'Large', autoSend: true };
const NEXT: DictationSettings = { transcribers: ['Large', 'Tiny'], transcriber: 'Tiny', autoSend: false };

describe('useDictationSettings', () => {
  test('loads the settings, then follows changes', async () => {
    // given
    let push: (s: DictationSettings) => void = () => undefined;
    window.maple = fakeMaple({
      dictation: {
        settings: vi.fn(() => Promise.resolve(FIRST)),
        onSettings: vi.fn((cb: (s: DictationSettings) => void) => {
          push = cb;
          return () => undefined;
        }),
      },
    });
    const { result } = renderHook(() => useDictationSettings());
    await waitFor(() => {
      expect(result.current).toEqual(FIRST);
    });
    // when
    act(() => {
      push(NEXT);
    });
    // then
    expect(result.current).toEqual(NEXT);
  });
});
