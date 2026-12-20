import { beforeEach, describe, expect, test, vi } from 'vitest';
import { noteTitle, noteWindows } from './noteWindows';

const { made } = vi.hoisted(() => ({ made: [] as unknown[] }));

vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events');
  class FakeWindow extends EventEmitter {
    options: unknown;
    destroyed = false;
    focus = vi.fn();
    restore = vi.fn();
    isMinimized = vi.fn(() => false);
    loadURL = vi.fn(() => Promise.resolve());
    loadFile = vi.fn(() => Promise.resolve());
    webContents = Object.assign(new EventEmitter(), {
      setWindowOpenHandler: vi.fn(),
      setZoomLevel: vi.fn(),
      isDestroyed: () => false,
      reload: vi.fn(),
      session: { setPermissionRequestHandler: vi.fn(), setPermissionCheckHandler: vi.fn() },
    });
    constructor(options: unknown) {
      super();
      this.options = options;
      made.push(this);
    }
    isDestroyed() {
      return this.destroyed;
    }
  }
  return { BrowserWindow: FakeWindow, shell: { openExternal: vi.fn() } };
});

type Made = {
  options: { title: string };
  focus: ReturnType<typeof vi.fn>;
  loadURL: ReturnType<typeof vi.fn>;
  loadFile: ReturnType<typeof vi.fn>;
  emit: (event: string) => boolean;
};

function window(index: number): Made {
  return made[index] as Made;
}

const page = {
  preload: '/app/preload/index.cjs',
  packaged: true,
  rendererUrl: undefined,
  indexFile: '/app/renderer/index.html',
  zoomLevel: () => 0,
};

describe('noteWindows', () => {
  beforeEach(() => {
    made.length = 0;
  });

  test('opens a note in a window that loads the page with the note in the hash', () => {
    // given
    const notes = noteWindows(page);

    // when
    notes.open('personal/Inbox/Scratch pad.md');

    // then
    expect(made).toHaveLength(1);
    expect(window(0).options.title).toBe('Scratch pad — Maple');
    expect(window(0).loadFile).toHaveBeenCalledWith('/app/renderer/index.html', {
      hash: 'note=personal%2FInbox%2FScratch%20pad.md',
    });
  });

  test('loads the dev server url with the note in the hash', () => {
    // given
    const notes = noteWindows({ ...page, rendererUrl: 'http://localhost:5173/' });

    // when
    notes.open('personal/a.md');

    // then
    expect(window(0).loadURL).toHaveBeenCalledWith('http://localhost:5173/#note=personal%2Fa.md');
  });

  test('focuses the open window when the same note opens again', () => {
    // given
    const notes = noteWindows(page);
    notes.open('personal/a.md');

    // when
    notes.open('personal/a.md');

    // then
    expect(made).toHaveLength(1);
    expect(window(0).focus).toHaveBeenCalled();
  });

  test('opens a new window once the old one closed', () => {
    // given
    const notes = noteWindows(page);
    notes.open('personal/a.md');
    window(0).emit('closed');

    // when
    notes.open('personal/a.md');

    // then
    expect(made).toHaveLength(2);
    expect(notes.all()).toEqual([made[1]]);
  });

  test.each([
    { path: 'personal/a.md', title: 'a — Maple' },
    { path: 'notes.md', title: 'notes — Maple' },
    { path: 'personal/todo.txt', title: 'todo.txt — Maple' },
  ])('titles $path as $title', ({ path, title }) => {
    // when
    const got = noteTitle(path);

    // then
    expect(got).toBe(title);
  });
});
