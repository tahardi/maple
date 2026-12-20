import { act, fireEvent, render, screen } from '@testing-library/react';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import { NoteWindow } from './NoteWindow';
import { SAVE_DELAY_MS } from './useNoteFile';

vi.mock('@renderer/card/viewer/editor/monacoSetup', () => ({}));

vi.mock('@monaco-editor/react', () => ({
  Editor: ({ value, onChange }: { value: string; onChange: (next: string) => void }) => (
    <textarea
      aria-label="Note text"
      value={value}
      onChange={(e) => {
        onChange(e.target.value);
      }}
    />
  ),
}));

function fakeNote(text = '- buy milk') {
  const changed: { value: () => void } = { value: () => undefined };
  const read = vi.fn(() => Promise.resolve(text));
  const write = vi.fn(() => Promise.resolve());
  fakeMaple({
    vault: {
      read,
      write,
      onChanged: vi.fn((cb: () => void) => {
        changed.value = cb;
        return () => undefined;
      }),
    },
  });
  return { read, write, changed };
}

describe('NoteWindow', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  test('shows the note name, its folder, and its text', async () => {
    // given
    fakeNote();

    // when
    render(<NoteWindow path="personal/Inbox/Scratch.md" />);

    // then
    expect(screen.getByRole('heading', { name: 'Scratch' })).toBeInTheDocument();
    expect(screen.getByText('personal / Inbox')).toBeInTheDocument();
    expect(await screen.findByLabelText('Note text')).toHaveValue('- buy milk');
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
  });

  test('saves the note once typing pauses', async () => {
    // given
    const { write } = fakeNote();
    render(<NoteWindow path="personal/Scratch.md" />);
    const box = await screen.findByLabelText('Note text');
    vi.useFakeTimers();

    // when
    fireEvent.change(box, { target: { value: '- buy milk\n- walk Maple' } });
    fireEvent.change(box, { target: { value: '- buy milk\n- walk Maple!' } });

    // then
    expect(screen.getByRole('status')).toHaveTextContent('Unsaved');
    expect(write).not.toHaveBeenCalled();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
    });
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith('personal/Scratch.md', '- buy milk\n- walk Maple!');
    expect(screen.getByRole('status')).toHaveTextContent('Saved');
  });

  test('Ctrl+S saves right away', async () => {
    // given
    const { write } = fakeNote();
    render(<NoteWindow path="personal/Scratch.md" />);
    const box = await screen.findByLabelText('Note text');
    fireEvent.change(box, { target: { value: 'now' } });

    // when
    fireEvent.keyDown(box, { key: 's', ctrlKey: true });

    // then
    expect(write).toHaveBeenCalledWith('personal/Scratch.md', 'now');
  });

  test('reloads the note when it changes on disk and nothing is unsaved', async () => {
    // given
    const { read, changed } = fakeNote();
    render(<NoteWindow path="personal/Scratch.md" />);
    await screen.findByLabelText('Note text');
    read.mockResolvedValue('- written by Claude');

    // when
    act(() => {
      changed.value();
    });

    // then
    expect(await screen.findByDisplayValue('- written by Claude')).toBeInTheDocument();
  });

  test('reloads the note when the window gets focus', async () => {
    // given
    const { read } = fakeNote();
    render(<NoteWindow path="personal/Scratch.md" />);
    await screen.findByLabelText('Note text');
    read.mockResolvedValue('- changed while away');

    // when
    act(() => {
      window.dispatchEvent(new Event('focus'));
    });

    // then
    expect(await screen.findByDisplayValue('- changed while away')).toBeInTheDocument();
  });

  test('keeps unsaved typing when the note changes on disk', async () => {
    // given
    const { read, changed } = fakeNote();
    render(<NoteWindow path="personal/Scratch.md" />);
    const box = await screen.findByLabelText('Note text');
    fireEvent.change(box, { target: { value: 'mine' } });
    read.mockResolvedValue('theirs');

    // when
    await act(async () => {
      changed.value();
      await Promise.resolve();
    });

    // then
    expect(box).toHaveValue('mine');
  });

  test('shows why a save failed and keeps the text', async () => {
    // given
    const { write } = fakeNote();
    write.mockRejectedValue(new Error('disk full'));
    render(<NoteWindow path="personal/Scratch.md" />);
    const box = await screen.findByLabelText('Note text');
    fireEvent.change(box, { target: { value: 'keep me' } });

    // when
    fireEvent.keyDown(box, { key: 's', ctrlKey: true });

    // then
    expect(await screen.findByText('saving note: disk full')).toBeInTheDocument();
    expect(box).toHaveValue('keep me');
    expect(screen.getByRole('status')).toHaveTextContent('Unsaved');
  });
});
