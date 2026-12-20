import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { noteTitle, noteWindows, SAVE_BOUNDS_MS } from './noteWindows';
import type { SavedNoteWindow } from './savedNoteWindow';

const { made } = vi.hoisted(() => ({ made: [] as unknown[] }));

vi.mock('electron', async () => {
  const { EventEmitter } = await import('node:events');
  class FakeWindow extends EventEmitter {
    options: { x?: number; y?: number; width: number; height: number };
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
    constructor(options: { x?: number; y?: number; width: number; height: number }) {
      super();
      this.options = options;
      made.push(this);
    }
    isDestroyed() {
      return this.destroyed;
    }
    getBounds() {
      return { x: this.options.x ?? 0, y: this.options.y ?? 0, width: this.options.width, height: this.options.height };
    }
  }
  return { BrowserWindow: FakeWindow, shell: { openExternal: vi.fn() } };
});

type Made = {
  options: { title: string; x?: number; y?: number; width: number; height: number };
  destroyed: boolean;
  focus: ReturnType<typeof vi.fn>;
  loadURL: ReturnType<typeof vi.fn>;
  loadFile: ReturnType<typeof vi.fn>;
  emit: (event: string) => boolean;
};

function window(index: number): Made {
  return made[index] as Made;
}

function close(win: Made) {
  win.emit('close');
  win.destroyed = true;
  win.emit('closed');
}

const screenArea = { x: 0, y: 0, width: 2560, height: 1440 };

function setup(rendererUrl?: string) {
  const saved: SavedNoteWindow[][] = [];
  const quit = { value: false };
  const notes = noteWindows({
    preload: '/app/preload/index.cjs',
    packaged: true,
    rendererUrl,
    indexFile: '/app/renderer/index.html',
    zoomLevel: () => 0,
    workAreas: () => [screenArea],
    quitting: () => quit.value,
    save: (windows) => {
      saved.push(windows);
    },
  });
  return { notes, saved, quit, last: () => saved.at(-1) };
}

describe('noteWindows', () => {
  beforeEach(() => {
    made.length = 0;
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test('opens a note in a window that loads the page with the note in the hash', () => {
    // given
    const { notes } = setup();

    // when
    notes.open('personal/Inbox/Scratch pad.md');

    // then
    expect(made).toHaveLength(1);
    expect(window(0).options.title).toBe('Scratch pad · personal/Inbox — Maple');
    expect(window(0).loadFile).toHaveBeenCalledWith('/app/renderer/index.html', {
      hash: 'note=personal%2FInbox%2FScratch%20pad.md',
    });
  });

  test('loads the dev server url with the note in the hash', () => {
    // given
    const { notes } = setup('http://localhost:5173/');

    // when
    notes.open('personal/a.md');

    // then
    expect(window(0).loadURL).toHaveBeenCalledWith('http://localhost:5173/#note=personal%2Fa.md');
  });

  test('focuses the open window when the same note opens again', () => {
    // given
    const { notes } = setup();
    notes.open('personal/a.md');

    // when
    notes.open('personal/a.md');

    // then
    expect(made).toHaveLength(1);
    expect(window(0).focus).toHaveBeenCalled();
  });

  test('opens a new window once the old one closed', () => {
    // given
    const { notes } = setup();
    notes.open('personal/a.md');
    close(window(0));

    // when
    notes.open('personal/a.md');

    // then
    expect(made).toHaveLength(2);
    expect(notes.all()).toEqual([made[1]]);
  });

  test('saves each open window and where it is', () => {
    // given
    const { notes, last } = setup();

    // when
    notes.open('personal/a.md', { x: 100, y: 50, width: 700, height: 900 });
    notes.open('personal/b.md');

    // then
    expect(last()).toEqual([
      { path: 'personal/a.md', bounds: { x: 100, y: 50, width: 700, height: 900 } },
      { path: 'personal/b.md', bounds: { x: 0, y: 0, width: 760, height: 960 } },
    ]);
  });

  test('forgets a window you close', () => {
    // given
    const { notes, last } = setup();
    notes.open('personal/a.md');
    notes.open('personal/b.md');

    // when
    close(window(0));

    // then
    expect(last()).toEqual([{ path: 'personal/b.md', bounds: { x: 0, y: 0, width: 760, height: 960 } }]);
  });

  test('keeps windows that close because Maple quits', () => {
    // given
    const { notes, quit, last } = setup();
    notes.open('personal/a.md');
    quit.value = true;

    // when
    close(window(0));

    // then
    expect(last()).toEqual([{ path: 'personal/a.md', bounds: { x: 0, y: 0, width: 760, height: 960 } }]);
  });

  test('keeps every window when Maple quits right after one moved', () => {
    // given
    const { notes, quit, last } = setup();
    notes.open('personal/a.md');
    notes.open('personal/b.md');
    vi.useFakeTimers();
    window(1).emit('move');
    quit.value = true;

    // when
    close(window(0));
    close(window(1));
    vi.runAllTimers();

    // then
    expect(last()?.map((w) => w.path)).toEqual(['personal/a.md', 'personal/b.md']);
  });

  test('saves a moved window once it stops moving', () => {
    // given
    const { notes, saved } = setup();
    notes.open('personal/a.md');
    vi.useFakeTimers();
    const before = saved.length;

    // when
    window(0).emit('move');
    window(0).emit('move');

    // then
    expect(saved).toHaveLength(before);
    vi.advanceTimersByTime(SAVE_BOUNDS_MS);
    expect(saved).toHaveLength(before + 1);
  });

  test.each([
    { name: 'on screen', bounds: { x: 300, y: 200, width: 700, height: 900 }, want: { x: 300, y: 200 } },
    { name: 'off every screen', bounds: { x: 6000, y: 200, width: 700, height: 900 }, want: {} },
  ])('places a window that was $name', ({ bounds, want }) => {
    // given
    const { notes } = setup();

    // when
    notes.open('personal/a.md', bounds);

    // then
    expect(window(0).options.x).toBe(want.x);
    expect(window(0).options.y).toBe(want.y);
    expect(window(0).options.width).toBe(700);
  });

  test.each([
    { path: 'personal/a.md', title: 'a · personal — Maple' },
    { path: 'notes.md', title: 'notes — Maple' },
    { path: 'personal/Projects/todo.txt', title: 'todo.txt · personal/Projects — Maple' },
  ])('titles $path as $title', ({ path, title }) => {
    // when
    const got = noteTitle(path);

    // then
    expect(got).toBe(title);
  });
});
