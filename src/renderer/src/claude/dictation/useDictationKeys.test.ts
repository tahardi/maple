import { fireEvent, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { fakeMaple } from '../../testing/fakeMaple';
import type { Dictation, DictationPhase } from './useDictation';
import { useDictationKeys } from './useDictationKeys';

const shown = { value: true };

function setup(phase: DictationPhase, enabled = true) {
  let menuToggle: () => void = () => undefined;
  window.maple = fakeMaple({
    dictation: {
      onToggle: vi.fn((cb: () => void) => {
        menuToggle = cb;
        return () => undefined;
      }),
    },
  });
  const dictation: Dictation = { phase, notice: null, toggle: vi.fn(), cancel: vi.fn(), dismiss: vi.fn() };
  const el = document.createElement('div');
  el.checkVisibility = () => shown.value;
  const host = { current: el };
  renderHook(() => {
    useDictationKeys(host, dictation, enabled);
  });
  return {
    dictation,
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
  beforeEach(() => {
    shown.value = true;
  });

  test('a double Ctrl tap toggles dictation', () => {
    // given
    const { dictation } = setup('idle');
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
    shown.value = !hidden;
    const { dictation } = setup('idle', enabled);
    // when
    tapCtrl();
    tapCtrl();
    // then
    expect(dictation.toggle).not.toHaveBeenCalled();
  });

  test.each([
    { phase: 'listening' as const, cancels: 1 },
    { phase: 'starting' as const, cancels: 1 },
    { phase: 'idle' as const, cancels: 0 },
    { phase: 'transcribing' as const, cancels: 0 },
  ])('Esc while $phase cancels $cancels times', ({ phase, cancels }) => {
    // given
    const { dictation } = setup(phase);
    // when
    fireEvent.keyDown(window, { key: 'Escape' });
    // then
    expect(dictation.cancel).toHaveBeenCalledTimes(cancels);
  });

  test('Esc that cancels never reaches the terminal', () => {
    // given
    setup('listening');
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
    shown.value = !hidden;
    const { dictation, menuToggle } = setup('idle');
    // when
    menuToggle();
    // then
    expect(dictation.toggle).toHaveBeenCalledTimes(toggles);
  });
});
