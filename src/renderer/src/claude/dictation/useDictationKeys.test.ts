import { fireEvent, renderHook } from '@testing-library/react';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import type { Dictation, DictationPhase } from './useDictation';
import { useDictationKeys } from './useDictationKeys';

type Setup = { phase?: DictationPhase; hidden?: boolean; enabled?: boolean };

function setup({ phase = 'idle', hidden = false, enabled = true }: Setup = {}) {
  let menuToggle: () => void = () => undefined;
  const unsubscribe = vi.fn();
  fakeMaple({
    dictation: {
      onToggle: vi.fn((cb: () => void) => {
        menuToggle = cb;
        return unsubscribe;
      }),
    },
  });
  const dictation: Dictation = { phase, notice: null, toggle: vi.fn(), cancel: vi.fn(), dismiss: vi.fn() };
  const pane = document.createElement('div');
  pane.checkVisibility = () => !hidden;
  const host = { current: pane };
  const { unmount } = renderHook(() => {
    useDictationKeys(host, dictation, enabled);
  });
  return {
    dictation,
    unmount,
    unsubscribe,
    menuToggle: () => {
      menuToggle();
    },
  };
}

function tapCtrl(): void {
  fireEvent.keyDown(window, { key: 'Control' });
  fireEvent.keyUp(window, { key: 'Control' });
}

describe('useDictationKeys', () => {
  test('a double Ctrl tap toggles dictation', () => {
    // given
    const { dictation } = setup();
    // when
    tapCtrl();
    tapCtrl();
    // then
    expect(dictation.toggle).toHaveBeenCalledTimes(1);
  });

  test.each([
    { name: 'the pane is hidden', hidden: true, enabled: true },
    { name: 'no transcriber is set up', hidden: false, enabled: false },
  ])('a double Ctrl tap does nothing when $name', ({ hidden, enabled }) => {
    // given
    const { dictation } = setup({ hidden, enabled });
    // when
    tapCtrl();
    tapCtrl();
    // then
    expect(dictation.toggle).not.toHaveBeenCalled();
  });

  test.each([
    { phase: 'listening' as const, hidden: false, cancels: 1 },
    { phase: 'starting' as const, hidden: false, cancels: 1 },
    { phase: 'idle' as const, hidden: false, cancels: 0 },
    { phase: 'transcribing' as const, hidden: false, cancels: 0 },
    { phase: 'listening' as const, hidden: true, cancels: 0 },
  ])('Esc while $phase cancels $cancels times when hidden is $hidden', ({ phase, hidden, cancels }) => {
    // given
    const { dictation } = setup({ phase, hidden });
    // when
    fireEvent.keyDown(window, { key: 'Escape' });
    // then
    expect(dictation.cancel).toHaveBeenCalledTimes(cancels);
  });

  test('a double Ctrl tap still stops a recording when dictation is turned off', () => {
    // given
    const { dictation } = setup({ phase: 'listening', enabled: false });
    // when
    tapCtrl();
    tapCtrl();
    // then
    expect(dictation.toggle).toHaveBeenCalledTimes(1);
  });

  test('unmounting stops reacting to keys and the menu', () => {
    // given
    const { dictation, unmount, unsubscribe } = setup();
    unmount();
    // when
    tapCtrl();
    tapCtrl();
    // then
    expect(dictation.toggle).not.toHaveBeenCalled();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  });

  test('Esc that cancels never reaches the terminal', () => {
    // given
    setup({ phase: 'listening' });
    const terminal = vi.fn();
    document.body.addEventListener('keydown', terminal);
    // when
    fireEvent.keyDown(document.body, { key: 'Escape' });
    // then
    expect(terminal).not.toHaveBeenCalled();
    document.body.removeEventListener('keydown', terminal);
  });

  test.each([
    { name: 'shown', hidden: false, toggles: 1 },
    { name: 'hidden', hidden: true, toggles: 0 },
  ])('the menu toggle reaches a $name pane $toggles times', ({ hidden, toggles }) => {
    // given
    const { dictation, menuToggle } = setup({ hidden });
    // when
    menuToggle();
    // then
    expect(dictation.toggle).toHaveBeenCalledTimes(toggles);
  });
});
