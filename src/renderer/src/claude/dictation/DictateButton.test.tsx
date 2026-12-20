import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import type { DictationSettings } from '@shared/types/dictation/dictationSettings';
import { DictateButton } from './DictateButton';
import type { Dictation, DictationPhase } from './useDictation';

const READY: DictationSettings = { transcribers: ['Whisper'], transcriber: 'Whisper', autoSend: true };

function dictation(phase: DictationPhase): Dictation {
  return { phase, notice: null, toggle: vi.fn(), cancel: vi.fn(), dismiss: vi.fn() };
}

describe('DictateButton', () => {
  test('is disabled with a reason when no transcriber is set up', () => {
    // given
    const settings = { transcribers: [], transcriber: null, autoSend: true };
    // when
    render(<DictateButton dictation={dictation('idle')} settings={settings} />);
    // then
    expect(screen.getByRole('button', { name: 'Dictate' })).toBeDisabled();
    expect(screen.getByText('Add a transcriber to config to dictate')).toBeInTheDocument();
  });

  test('idle shows the hotkey and starts on click', () => {
    // given
    const d = dictation('idle');
    render(<DictateButton dictation={d} settings={READY} />);
    // when
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }));
    // then
    expect(screen.getByText('or double-tap Ctrl')).toBeInTheDocument();
    expect(d.toggle).toHaveBeenCalledTimes(1);
  });

  test.each([
    { autoSend: true, hint: 'Listening. Double-tap Ctrl to send, Esc to cancel' },
    { autoSend: false, hint: 'Listening. Double-tap Ctrl to finish, Esc to cancel' },
  ])('listening with autoSend $autoSend says how to finish', ({ autoSend, hint }) => {
    // given
    const d = dictation('listening');
    render(<DictateButton dictation={d} settings={{ ...READY, autoSend }} />);
    // when
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stop dictation' }));
    // then
    expect(screen.getByText(hint)).toBeInTheDocument();
    expect(d.cancel).toHaveBeenCalledTimes(1);
    expect(d.toggle).toHaveBeenCalledTimes(1);
  });

  test.each([
    { phase: 'starting' as const, label: 'Opening the microphone…' },
    { phase: 'transcribing' as const, label: 'Transcribing…' },
  ])('$phase is busy', ({ phase, label }) => {
    // given
    const d = dictation(phase);
    // when
    render(<DictateButton dictation={d} settings={READY} />);
    // then
    expect(screen.getByRole('button', { name: label })).toBeDisabled();
  });
});
