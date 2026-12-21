import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { fakeMaple } from '@renderer/testing/fakeMaple';
import { useMaple } from '@renderer/store';
import { NOTE_WINDOW_TAB, NoteWindow } from './NoteWindow';

vi.mock('@renderer/card/viewer/editor/monacoSetup', () => ({}));

vi.mock('@monaco-editor/react', () => ({
  useMonaco: () => null,
  Editor: () => <div data-testid="editor" />,
  DiffEditor: () => <div data-testid="diff-editor" />,
}));

function fakeNotes() {
  const poppedIn: { value: (path: string) => void } = { value: () => undefined };
  const read = vi.fn((path: string) => Promise.resolve(`# ${path}`));
  const write = vi.fn(() => Promise.resolve());
  fakeMaple({
    vault: {
      read,
      write,
      onPopIn: vi.fn((cb: (path: string) => void) => {
        poppedIn.value = cb;
        return () => undefined;
      }),
    },
  });
  return { read, write, poppedIn };
}

describe('NoteWindow', () => {
  beforeEach(() => {
    localStorage.clear();
    useMaple.setState({ drafts: {} });
    vi.stubGlobal(
      'ResizeObserver',
      vi.fn(function ResizeObserver() {
        return { observe: vi.fn(), disconnect: vi.fn() };
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test('opens the first note as a tab with Edit and Wrap', async () => {
    // given
    fakeNotes();

    // when
    render(<NoteWindow first="personal/Scratch.md" />);

    // then
    expect(screen.getByRole('tab', { name: 'Scratch.md' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('heading', { name: 'personal/Scratch.md' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Wrap/ })).toBeInTheDocument();
  });

  test('adds a popped-out note as a new tab and shows it', async () => {
    // given
    const { poppedIn } = fakeNotes();
    render(<NoteWindow first="personal/Scratch.md" />);

    // when
    act(() => {
      poppedIn.value('personal/Projects/Plan.md');
    });

    // then
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Scratch.md', 'Plan.md']);
    expect(screen.getByRole('tab', { name: 'Plan.md' })).toHaveAttribute('aria-selected', 'true');
    expect(await screen.findByRole('heading', { name: 'personal/Projects/Plan.md' })).toBeInTheDocument();
  });

  test('brings back its tabs when it reopens without a note', () => {
    // given
    const { poppedIn } = fakeNotes();
    const first = render(<NoteWindow first="personal/Scratch.md" />);
    act(() => {
      poppedIn.value('personal/Plan.md');
    });
    first.unmount();

    // when
    render(<NoteWindow first={null} />);

    // then
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Scratch.md', 'Plan.md']);
    expect(screen.getByRole('tab', { name: 'Plan.md' })).toHaveAttribute('aria-selected', 'true');
  });

  test('says how to add notes when it has none', () => {
    // given
    fakeNotes();

    // when
    render(<NoteWindow first={null} />);

    // then
    expect(
      screen.getByText('Right-click a note on the Vaults page and pick Open in notes window.'),
    ).toBeInTheDocument();
  });

  test('saves unsaved edits when the window closes', () => {
    // given
    const { write } = fakeNotes();
    render(<NoteWindow first="personal/Scratch.md" />);
    act(() => {
      useMaple.getState().setDraft(NOTE_WINDOW_TAB, 'vault:personal/Scratch.md', { text: '- milk', disk: '' });
    });

    // when
    window.dispatchEvent(new Event('beforeunload'));

    // then
    expect(write).toHaveBeenCalledWith('personal/Scratch.md', '- milk');
  });

  test('loads only saved vault notes and falls back to the first when the saved active one is not open', () => {
    // given
    fakeNotes();
    localStorage.setItem(
      'maple.noteWindow',
      JSON.stringify({
        openFiles: ['vault:personal/a.md', 'src/main.ts', 7, 'vault:personal/b.md'],
        activeFile: 'src/main.ts',
      }),
    );

    // when
    render(<NoteWindow first={null} />);

    // then
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['a.md', 'b.md']);
    expect(screen.getByRole('tab', { name: 'a.md' })).toHaveAttribute('aria-selected', 'true');
  });

  test('shows the empty message when the saved tabs cannot be read', () => {
    // given
    fakeNotes();
    localStorage.setItem('maple.noteWindow', '{not json');

    // when
    render(<NoteWindow first={null} />);

    // then
    expect(
      screen.getByText('Right-click a note on the Vaults page and pick Open in notes window.'),
    ).toBeInTheDocument();
  });

  test('selects a popped-in note that is already open without a second tab', () => {
    // given
    const { poppedIn } = fakeNotes();
    render(<NoteWindow first="personal/Scratch.md" />);
    act(() => {
      poppedIn.value('personal/Plan.md');
    });

    // when
    act(() => {
      poppedIn.value('personal/Scratch.md');
    });

    // then
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual(['Scratch.md', 'Plan.md']);
    expect(screen.getByRole('tab', { name: 'Scratch.md' })).toHaveAttribute('aria-selected', 'true');
  });

  test('shows the empty message and saves no tabs after the last tab closes', async () => {
    // given
    fakeNotes();
    render(<NoteWindow first="personal/Scratch.md" />);

    // when
    await userEvent.click(screen.getByRole('button', { name: /^Close / }));

    // then
    expect(
      screen.getByText('Right-click a note on the Vaults page and pick Open in notes window.'),
    ).toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('maple.noteWindow') ?? 'null')).toEqual({ openFiles: [], activeFile: null });
  });

  test('stops saving edits on close once it is gone', () => {
    // given
    const { write } = fakeNotes();
    const shown = render(<NoteWindow first="personal/Scratch.md" />);
    act(() => {
      useMaple.getState().setDraft(NOTE_WINDOW_TAB, 'vault:personal/Scratch.md', { text: '- milk', disk: '' });
    });
    shown.unmount();

    // when
    window.dispatchEvent(new Event('beforeunload'));

    // then
    expect(write).not.toHaveBeenCalled();
  });
});
