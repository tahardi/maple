import { fireEvent, render, screen } from '@testing-library/react';
import type { DictationSettings } from '@shared/types/dictation/dictationSettings';
import { DictateButton } from './DictateButton';
import type { Dictation, DictationPhase } from './useDictation';

const READY: DictationSettings = { transcribers: ['Whisper'], transcriber: 'Whisper', autoSend: true };
const NOT_SET_UP: DictationSettings = { transcribers: [], transcriber: null, autoSend: true };

function dictationIn(phase: DictationPhase): Dictation {
  return { phase, notice: null, toggle: vi.fn(), cancel: vi.fn(), dismiss: vi.fn() };
}

describe('DictateButton', () => {
  test.each([
    {
      name: 'no transcriber is set up',
      settings: NOT_SET_UP,
      ended: false,
      reason: 'Add a transcriber to config to dictate',
    },
    { name: 'the session has ended', settings: READY, ended: true, reason: 'Resume the session to dictate' },
  ])('is disabled with a reason when $name', ({ settings, ended, reason }) => {
    // given
    const dictation = dictationIn('idle');
    // when
    render(<DictateButton dictation={dictation} settings={settings} ended={ended} />);
    // then
    expect(screen.getByRole('button', { name: 'Dictate' })).toBeDisabled();
    expect(screen.getByText(reason)).toBeInTheDocument();
  });

  test.each([
    { name: 'the transcriber is removed', settings: NOT_SET_UP, ended: false },
    { name: 'the session ends', settings: READY, ended: true },
  ])('listening can still be stopped after $name', ({ settings, ended }) => {
    // given
    const dictation = dictationIn('listening');
    // when
    render(<DictateButton dictation={dictation} settings={settings} ended={ended} />);
    // then
    expect(screen.getByRole('button', { name: 'Stop dictation' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeEnabled();
  });

  test('idle is a round mic button that starts on click', () => {
    // given
    const dictation = dictationIn('idle');
    render(<DictateButton dictation={dictation} settings={READY} ended={false} />);
    // when
    fireEvent.click(screen.getByRole('button', { name: 'Dictate' }));
    // then
    expect(screen.getByRole('button', { name: 'Dictate' })).toHaveAttribute('data-shape', 'round');
    expect(dictation.toggle).toHaveBeenCalledTimes(1);
  });

  test.each([
    { autoSend: true, hint: 'Listening. Double-tap Ctrl to send, Esc to cancel' },
    { autoSend: false, hint: 'Listening. Double-tap Ctrl to finish, Esc to cancel' },
  ])('listening with autoSend $autoSend says how to finish', ({ autoSend, hint }) => {
    // given
    const dictation = dictationIn('listening');
    render(<DictateButton dictation={dictation} settings={{ ...READY, autoSend }} ended={false} />);
    // when
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Stop dictation' }));
    // then
    expect(screen.getByText(hint)).toBeInTheDocument();
    expect(dictation.cancel).toHaveBeenCalledTimes(1);
    expect(dictation.toggle).toHaveBeenCalledTimes(1);
  });

  test.each([
    { phase: 'starting' as const, label: 'Opening the microphone…' },
    { phase: 'transcribing' as const, label: 'Transcribing…' },
  ])('$phase is busy', ({ phase, label }) => {
    // given
    const dictation = dictationIn(phase);
    // when
    render(<DictateButton dictation={dictation} settings={READY} ended={false} />);
    // then
    expect(screen.getByRole('button', { name: label })).toBeDisabled();
  });
});
